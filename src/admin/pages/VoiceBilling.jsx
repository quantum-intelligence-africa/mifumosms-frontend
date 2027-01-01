import React, { useContext } from 'react';
import { adminFetch, AppContext, BASE_URL, getToken, voiceAdminFetch } from '../core';
import CallCenterBilling from '../CallCenterBilling';
import { CcTenantPicker } from './CallCenterPlans';

/** Finance > Voice Minutes: packages, balances, purchases, refunds, corrections and settings of calling minutes. */
export default function VoiceBilling() {
  const { onLogout, showToast } = useContext(AppContext);
  return <CallCenterBilling adminFetch={adminFetch} voiceAdminFetch={voiceAdminFetch} getToken={getToken} baseUrl={BASE_URL} TenantPicker={CcTenantPicker} onLogout={onLogout} showToast={showToast}/>;
}
