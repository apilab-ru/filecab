import { ApiErrorCode } from '@filecab/contracts';
import { RequestDtoPipe } from '../http/validation';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import type { Request, Response, CookieOptions } from 'express';
import { AuthService, type AuthIdentity, type SessionTokens } from './auth.service';
import { AuthClient } from './credentials';
import { clearSessionCookies, sessionCookieNames, sessionCookieOptions } from './session-cookies';
import { AuthGuard, CurrentAccount, readCookie } from './auth.guard';
import {
  AccountDto,
  ExtensionConfigQueryDto,
  ExtensionLoginConfigDto,
  ExchangeDto,
  ExtensionLinkDto,
  ExtensionTokensDto,
  LinkCodeDto,
  WebsiteExchangeDto,
  WebsiteLinkDto,
  GoogleCallbackDto,
  LoginStartDto,
  RefreshDto,
} from './auth.dto';
import { ApiErrorDto } from '../http/openapi.dto';
import { ApiException } from '../http/api-error';
import { DATABASE_READINESS, type DatabaseReadiness } from '../health/readiness';
import { PublicRateLimiter } from '../http/public-rate-limit';

/** Link requests that one account can send in each 60 s window. */
const LINK_ACCOUNT_LIMIT = 10;

/** Link requests that one IP address can send in each 60 s window. */
const LINK_ADDRESS_LIMIT = 30;

/** Counts link requests for one endpoint by account and by IP address. */
interface LinkLimiters {
  account: PublicRateLimiter;
  address: PublicRateLimiter;
}

/** Creates the fixed-window limiters of one link endpoint. */
function linkLimiters(): LinkLimiters {
  return {
    account: new PublicRateLimiter(LINK_ACCOUNT_LIMIT),
    address: new PublicRateLimiter(LINK_ADDRESS_LIMIT),
  };
}

/** Rejects a request that is not from one exact allowlisted origin, in every NODE_ENV. */
function assertOrigin(request: Request, origins: string[], csrfHeader: boolean): void {
  const origin = request.get('origin');

  if (
    !origin ||
    !origins.includes(origin) ||
    (csrfHeader && request.get('x-filecab-request') !== '1')
  )
    throw new ApiException(403, ApiErrorCode.Forbidden, 'Origin is not allowed for this operation');
}

/** Records one link request and rejects it when the account or the address is over its limit. */
function takeLinkLimit(limiters: LinkLimiters, ownerId: string, request: Request): void {
  const wait = Math.max(
    limiters.address.take(request.ip ?? 'unknown'),
    limiters.account.take(ownerId),
  );

  if (wait > 0)
    throw new ApiException(
      429,
      ApiErrorCode.RateLimited,
      'Too many requests',
      true,
      undefined,
      wait,
    );
}

@ApiTags('Authentication')
@ApiResponse({
  status: 400,
  type: ApiErrorDto,
  description: 'Invalid input or callback destination',
})
@ApiResponse({
  status: 401,
  type: ApiErrorDto,
  description: 'Invalid, expired, revoked or replayed credentials',
})
@ApiResponse({
  status: 403,
  type: ApiErrorDto,
  description: 'Origin, CSRF or HTTPS requirement failed',
})
@ApiResponse({
  status: 503,
  type: ApiErrorDto,
  description: 'Google login disabled or temporarily unavailable',
})
@ApiResponse({ status: 413, type: ApiErrorDto, description: 'Request body exceeds the size limit' })
@ApiResponse({ status: 415, type: ApiErrorDto, description: 'JSON content type required' })
@ApiResponse({
  status: 500,
  type: ApiErrorDto,
  description: 'Unexpected internal failure; no private details returned',
})
@Controller('auth')
export class AuthController {
  private readonly extensionLinkLimits = linkLimiters();

  private readonly websiteLinkLimits = linkLimiters();

  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(DATABASE_READINESS) private readonly database: DatabaseReadiness,
  ) {}

  private get names() {
    return sessionCookieNames(this.auth.environment);
  }

  private cookieOptions(): CookieOptions {
    return sessionCookieOptions(this.auth.environment);
  }

  private writeTokens(response: Response, tokens: SessionTokens): void {
    response.cookie(this.names.access, tokens.accessToken, {
      ...this.cookieOptions(),
      expires: new Date(tokens.accessExpiresAt),
    });
    response.cookie(this.names.refresh, tokens.refreshToken, {
      ...this.cookieOptions(),
      expires: new Date(tokens.sessionExpiresAt),
    });
  }

  @Get('extension/config')
  @ApiOperation({ summary: 'Check public extension login configuration', security: [] })
  @ApiQuery({ type: ExtensionConfigQueryDto })
  @ApiResponse({ status: 200, type: ExtensionLoginConfigDto })
  async extensionConfig(
    @Query(new RequestDtoPipe(ExtensionConfigQueryDto)) input: ExtensionConfigQueryDto,
  ): Promise<ExtensionLoginConfigDto> {
    try {
      await this.database.check();
    } catch {
      throw new ApiException(
        503,
        ApiErrorCode.ServiceUnavailable,
        'Service temporarily unavailable',
        true,
      );
    }

    return {
      schemaVersion: 1,
      googleEnabled: this.auth.environment.google.enabled,
      extensionAllowed: this.auth.environment.extensionOrigins.includes(
        `chrome-extension://${input.extensionId}`,
      ),
    };
  }

  @Get('google/start')
  @ApiOperation({ summary: 'Start browser-bound Google login', security: [] })
  @ApiQuery({ type: LoginStartDto })
  @ApiResponse({
    status: 302,
    description: 'Redirect to Google; sets an HttpOnly login-binding cookie',
  })
  async start(
    @Query(new RequestDtoPipe(LoginStartDto)) input: LoginStartDto,
    @Res() response: Response,
  ): Promise<void> {
    const result = await this.auth.start(
      input.client,
      input.returnTo,
      input.challenge,
      input.attempt,
    );
    response.cookie(this.names.login, result.binding, {
      ...this.cookieOptions(),
      maxAge: this.auth.environment.auth.loginSeconds * 1000,
    });
    response.redirect(result.url);
  }

  @Get('google/callback')
  @ApiOperation({
    summary: 'Complete Google login',
    security: [],
    description:
      'Browser-bound, single-use state. Ancillary Google parameters are ignored. Website return contains no tokens; extension return contains only a short-lived exchange code and attempt.',
  })
  @ApiQuery({ type: GoogleCallbackDto })
  @ApiResponse({ status: 302, description: 'Allowlisted website or extension redirect' })
  async callback(
    @Query() query: Record<string, unknown>,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const input = (await new RequestDtoPipe(GoogleCallbackDto).transform(
      Object.fromEntries(
        ['state', 'code', 'error']
          .filter((key) => query[key] !== undefined)
          .map((key) => [key, query[key]]),
      ),
      { type: 'query' },
    )) as GoogleCallbackDto;
    const binding = readCookie(request, this.names.login);
    response.clearCookie(this.names.login, this.cookieOptions());

    if (!binding) throw new ApiException(401, ApiErrorCode.Unauthorized, 'Authentication required');

    const result = await this.auth.callback(
      input.state,
      binding,
      input.code,
      input.error !== undefined,
    );

    if (result.tokens) this.writeTokens(response, result.tokens);

    response.redirect(result.returnTo);
  }

  @Post('exchange')
  @HttpCode(200)
  @ApiOperation({ summary: 'Redeem extension login code', security: [] })
  @ApiBody({ type: ExchangeDto })
  @ApiResponse({ status: 200, type: ExtensionTokensDto })
  async exchange(
    @Body(new RequestDtoPipe(ExchangeDto)) input: ExchangeDto,
  ): Promise<SessionTokens> {
    return this.auth.exchange(input.code, input.attempt, input.verifier, input.expectedOwnerId);
  }

  @Post('extension/link')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Approve an extension link attempt for the website session',
    security: [{ cookie: [] }],
    description:
      'Website access cookie only. Requires an exact website Origin and X-Filecab-Request: 1 in every mode. Returns a single-use extension exchange code bound to the attempt and challenge.',
  })
  @ApiBody({ type: ExtensionLinkDto })
  @ApiResponse({ status: 200, type: LinkCodeDto })
  @ApiResponse({ status: 409, type: ApiErrorDto, description: 'The attempt already has a code' })
  @ApiResponse({ status: 429, type: ApiErrorDto, description: 'Too many link requests' })
  async extensionLink(
    @CurrentAccount() identity: AuthIdentity,
    @Body(new RequestDtoPipe(ExtensionLinkDto)) input: ExtensionLinkDto,
    @Req() request: Request,
  ): Promise<LinkCodeDto> {
    if (identity.client !== AuthClient.Website)
      throw new ApiException(401, ApiErrorCode.Unauthorized, 'Authentication required');

    assertOrigin(request, this.auth.environment.websiteOrigins, true);

    if (!this.auth.environment.extensionOrigins.includes(`chrome-extension://${input.extensionId}`))
      throw new ApiException(400, ApiErrorCode.ValidationError, 'Extension is not allowed');

    takeLinkLimit(this.extensionLinkLimits, identity.ownerId, request);

    return {
      code: await this.auth.extensionLink(identity.ownerId, input.attempt, input.challenge),
    };
  }

  @Post('website/link')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Approve a website link attempt for the extension session',
    security: [{ bearer: [] }],
    description:
      'Extension bearer access only. Requires an exact extension Origin. Returns a single-use website exchange code bound to the attempt and challenge.',
  })
  @ApiBody({ type: WebsiteLinkDto })
  @ApiResponse({ status: 200, type: LinkCodeDto })
  @ApiResponse({ status: 409, type: ApiErrorDto, description: 'The attempt already has a code' })
  @ApiResponse({ status: 429, type: ApiErrorDto, description: 'Too many link requests' })
  async websiteLink(
    @CurrentAccount() identity: AuthIdentity,
    @Body(new RequestDtoPipe(WebsiteLinkDto)) input: WebsiteLinkDto,
    @Req() request: Request,
  ): Promise<LinkCodeDto> {
    if (identity.client !== AuthClient.Extension)
      throw new ApiException(401, ApiErrorCode.Unauthorized, 'Authentication required');

    assertOrigin(request, this.auth.environment.extensionOrigins, false);
    takeLinkLimit(this.websiteLinkLimits, identity.ownerId, request);

    return { code: await this.auth.websiteLink(identity.ownerId, input.attempt, input.challenge) };
  }

  @Post('website/exchange')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Redeem a website link code',
    security: [],
    description:
      'No Authorization header. Requires an exact website Origin and X-Filecab-Request: 1 in every mode. Sets the website session cookies.',
  })
  @ApiBody({ type: WebsiteExchangeDto })
  @ApiResponse({ status: 200, type: AccountDto })
  @ApiResponse({
    status: 409,
    type: ApiErrorDto,
    description: 'The code belongs to another account',
  })
  async websiteExchange(
    @Body(new RequestDtoPipe(WebsiteExchangeDto)) input: WebsiteExchangeDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccountDto> {
    if (request.get('authorization'))
      throw new ApiException(401, ApiErrorCode.Unauthorized, 'Authentication required');

    assertOrigin(request, this.auth.environment.websiteOrigins, true);
    const tokens = await this.auth.websiteExchange(
      input.code,
      input.attempt,
      input.verifier,
      input.expectedOwnerId,
    );
    this.writeTokens(response, tokens);

    return {
      schemaVersion: 1,
      ownerId: tokens.ownerId,
      email: await this.auth.email(tokens.ownerId),
    };
  }

  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Rotate session credentials',
    security: [],
    description:
      'Website: empty JSON body and refresh cookie, with trusted Origin and X-Filecab-Request: 1. Extension: refreshToken in JSON without cookies. Consumed refresh replay revokes the session family.',
  })
  @ApiBody({ type: RefreshDto })
  @ApiResponse({
    status: 200,
    schema: {
      oneOf: [{ $ref: getSchemaPath(AccountDto) }, { $ref: getSchemaPath(ExtensionTokensDto) }],
    },
  })
  async refresh(
    @Body(new RequestDtoPipe(RefreshDto)) input: RefreshDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccountDto | SessionTokens> {
    const cookie = readCookie(request, this.names.refresh);

    if ((cookie && input.refreshToken) || request.get('authorization'))
      throw new ApiException(400, ApiErrorCode.ValidationError, 'Ambiguous refresh credentials');

    const token = cookie ?? input.refreshToken;

    if (!token) throw new ApiException(401, ApiErrorCode.Unauthorized, 'Authentication required');

    try {
      const tokens = await this.auth.refresh(
        token,
        cookie ? AuthClient.Website : AuthClient.Extension,
      );

      if (!cookie) return tokens;

      this.writeTokens(response, tokens);

      return {
        schemaVersion: 1,
        ownerId: tokens.ownerId,
        email: await this.auth.email(tokens.ownerId),
      };
    } catch (error) {
      if (cookie && error instanceof ApiException && error.httpStatus === 401)
        this.clearCookies(response);

      throw error;
    }
  }

  private assertNoInput(request: Request): void {
    if (Object.keys(request.query).length || request.body !== undefined)
      throw new ApiException(
        400,
        ApiErrorCode.ValidationError,
        'This operation accepts no query parameters or body',
      );
  }

  @Get('me')
  @UseGuards(AuthGuard)
  @ApiOperation({
    summary: 'Read authenticated account',
    security: [{ bearer: [] }, { cookie: [] }],
  })
  @ApiResponse({ status: 200, type: AccountDto })
  async me(@CurrentAccount() identity: AuthIdentity, @Req() request: Request): Promise<AccountDto> {
    this.assertNoInput(request);

    return {
      schemaVersion: 1,
      ownerId: identity.ownerId,
      email: await this.auth.email(identity.ownerId),
    };
  }

  private clearCookies(response: Response): void {
    clearSessionCookies(response, this.auth.environment);
  }

  @Post('logout')
  @UseGuards(AuthGuard)
  @HttpCode(204)
  @ApiOperation({ summary: 'Revoke current session', security: [{ bearer: [] }, { cookie: [] }] })
  @ApiResponse({ status: 204, description: 'Session revoked; website cookies cleared' })
  async logout(
    @CurrentAccount() identity: AuthIdentity,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    this.assertNoInput(request);
    await this.auth.logout(identity, false);

    if (identity.client === AuthClient.Website) this.clearCookies(response);
  }

  @Post('logout-all')
  @UseGuards(AuthGuard)
  @HttpCode(204)
  @ApiOperation({
    summary: 'Revoke all sessions of this account',
    security: [{ bearer: [] }, { cookie: [] }],
  })
  @ApiResponse({ status: 204, description: 'All owner sessions revoked; website cookies cleared' })
  async logoutAll(
    @CurrentAccount() identity: AuthIdentity,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    this.assertNoInput(request);
    await this.auth.logout(identity, true);

    if (identity.client === AuthClient.Website) this.clearCookies(response);
  }
}
