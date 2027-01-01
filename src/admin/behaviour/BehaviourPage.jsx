import { lazy, useContext } from 'react';
import { AppContext, adminFetch } from '../core';
import UserBehaviour from './UserBehaviour';

const Reports = lazy(() => import('../pages/UserBehaviour'));

export default function BehaviourPage() {
  const { onLogout } = useContext(AppContext);
  return <UserBehaviour adminFetch={adminFetch} onLogout={onLogout} Reports={Reports}/>;
}
