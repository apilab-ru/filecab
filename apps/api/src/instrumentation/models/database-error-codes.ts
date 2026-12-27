/** The codes of a database error that are safe to report. */
export interface DatabaseErrorCodes {
  /** The Prisma code, for example `P2021`. */
  prismaCode?: string;
  /** The PostgreSQL SQLSTATE, for example `42P01`, or an unconverted network code. */
  driverCode?: string;
  /** The driver adapter error kind, for example `TableDoesNotExist`. */
  kind?: string;
}
