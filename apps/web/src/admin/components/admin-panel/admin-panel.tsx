import './admin-panel.scss';

import { useCallback, useMemo, useState } from 'react';
import { Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { useTranslation } from '@filecab/library';
import { AdminContext } from '../../models/admin-context';
import { ADMIN_PATH } from '../../models/admin-path';
import { createOperatorApi } from '../../operator-api';
import { ADMIN_SECTIONS, type AdminPanelProps } from './model-admin-panel';

/** Lays out the section navigation and the open section of the admin panel. */
export function AdminPanel({ ownerId }: AdminPanelProps) {
  const { t } = useTranslation();
  const [denied, setDenied] = useState(false);
  const deny = useCallback(() => setDenied(true), []);
  const context = useMemo(
    () => ({ ownerId, api: createOperatorApi(ownerId), deny }),
    [ownerId, deny],
  );

  return (
    <div className="admin-panel">
      <h1 className="admin-panel__title">{t('navAdmin')}</h1>
      {denied ? (
        <p className="admin-panel__denied" role="alert">
          {t('adminAccessRequired')}
        </p>
      ) : (
        <AdminContext.Provider value={context}>
          <nav className="admin-panel__sections" aria-label={t('adminSections')}>
            {ADMIN_SECTIONS.map(({ path, label }) => (
              <NavLink
                key={path}
                className="admin-panel__section-link"
                to={path ? `${ADMIN_PATH}/${path}` : ADMIN_PATH}
                end
              >
                {t(label)}
              </NavLink>
            ))}
          </nav>
          <Routes>
            {ADMIN_SECTIONS.map(({ path, Content }) =>
              path ? (
                <Route key={path} path={path} element={<Content />} />
              ) : (
                <Route key={path} index element={<Content />} />
              ),
            )}
            <Route path="*" element={<Navigate replace to={ADMIN_PATH} />} />
          </Routes>
        </AdminContext.Provider>
      )}
    </div>
  );
}
