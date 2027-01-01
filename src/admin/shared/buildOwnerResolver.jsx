import React from 'react';

// Resolve the *end-customer* for a sender row.
// Two distinct paths because partner-owned senders carry the PARTNER's
// owner_id/owner_email (e.g. USR-00079 / development@swahilies.com), so a naive
// /users lookup would return the partner admin instead of the actual customer.
//
//  • If the sender's owner_email matches any registered partner-owner email →
//      route through partner-customer lookup (tenant_id, then sender name,
//      then company) and return the matched partner customer.
//  • Otherwise → /users lookup (direct user / our own company end-user).
//  • If neither finds a match, fall back gracefully so phone/name still render.
//
// Returns:
//   { name, phone, email, _source, _partner_name, _partner_email, _tenant_id } | null
export function buildOwnerResolver(users = [], partners = []) {
  const norm = (v) => String(v || '').trim().toLowerCase();

  // /users index by id and lowercased email
  const userByKey = new Map();
  users.forEach(u => {
    if (u.id)    userByKey.set(u.id, u);
    if (u.email) userByKey.set(norm(u.email), u);
  });

  // Partner indexes:
  //   partnerOwnerEmails — emails that *belong to partners* (signals "partner-owned sender")
  //   custByName / custByTenant — partner customers keyed by name and tenant_id
  //   partnerByOwnerEmail — owner-email → partner record (for fallback context)
  const partnerOwnerEmails    = new Set();
  const partnerByOwnerEmail   = new Map();
  const custByName            = new Map(); // each value is an array (multiple customers can share a name)
  const custByTenant          = new Map();

  partners.forEach(p => {
    const ownerEmail = norm(p.owner?.email);
    if (ownerEmail) {
      partnerOwnerEmails.add(ownerEmail);
      partnerByOwnerEmail.set(ownerEmail, p);
    }
    (p.customers || []).forEach(c => {
      const enriched = {
        name: c.name,
        phone: c.phone && c.phone !== '+' ? c.phone : null,
        email: c.email,
        tenant_id: c.tenant_id,
        subdomain: c.subdomain,
        partner_name:  p.name,
        partner_email: ownerEmail,
      };
      const nKey = norm(c.name);
      const tKey = norm(c.tenant_id);
      if (nKey) {
        if (!custByName.has(nKey)) custByName.set(nKey, []);
        custByName.get(nKey).push(enriched);
      }
      if (tKey) custByTenant.set(tKey, enriched);
    });
  });

  // Try several keys to find the partner customer. Tenant first (most reliable),
  // then exact sender name, then `company`, then a normalized prefix-match
  // (so "RICONSTORE" matches "RICONSTORE LTD" etc).
  const findPartnerCustomer = (s) => {
    const tenantKey  = norm(s.tenant_id || s.tenant);
    if (tenantKey && custByTenant.has(tenantKey)) return custByTenant.get(tenantKey);

    const senderName = norm(s.name || s.sender_name);
    const companyKey = norm(s.company);

    const exactList =
      (senderName && custByName.get(senderName)) ||
      (companyKey && custByName.get(companyKey));
    if (exactList && exactList.length) return exactList[0];

    // Loose match: sender name is a substring/prefix of customer name (or vice versa).
    if (senderName) {
      for (const [k, list] of custByName) {
        if (k.includes(senderName) || senderName.includes(k)) return list[0];
      }
    }
    if (companyKey) {
      for (const [k, list] of custByName) {
        if (k.includes(companyKey) || companyKey.includes(k)) return list[0];
      }
    }
    return null;
  };

  return function resolve(s) {
    if (!s) return null;

    // Sender API uses owner_id / owner_email; older code paths used user_id / user_email.
    const ownerId    = s.owner_id || s.user_id || s.user;
    const ownerEmail = norm(s.owner_email || s.user_email || s.email);
    const isPartnerOwned = partnerOwnerEmails.has(ownerEmail);

    // ── Partner-owned sender — prefer the customer over the partner admin user.
    if (isPartnerOwned) {
      const cust = findPartnerCustomer(s);
      if (cust) {
        return {
          name:  cust.name,
          email: cust.email || ownerEmail,
          phone: cust.phone,
          _source: 'partner_customer',
          _partner_name:  cust.partner_name,
          _partner_email: cust.partner_email,
          _tenant_id:     cust.tenant_id,
        };
      }
      // No customer match — return partner-context shell so the UI still shows
      // partner attribution and the sender's company/name as best-known label.
      const partner = partnerByOwnerEmail.get(ownerEmail);
      return {
        name:  s.company || s.name || ownerEmail,
        email: ownerEmail,
        phone: null,
        _source: 'partner_unmatched',
        _partner_name:  partner?.name || null,
        _partner_email: ownerEmail,
      };
    }

    // ── Non-partner ("our company users"): direct lookup against /users.
    const direct = (ownerId && userByKey.get(ownerId)) || (ownerEmail && userByKey.get(ownerEmail));
    if (direct) return { ...direct, _source: 'direct_user' };
    if (s.owner_name) return { name: s.owner_name, email: s.owner_email, phone: s.owner_phone, _source: 'direct_user' };

    // Last-ditch: maybe the sender name matches a partner customer even though
    // the email isn't a known partner. Try the loose matcher.
    const cust = findPartnerCustomer(s);
    if (cust) {
      return {
        name:  cust.name,
        email: cust.email || ownerEmail,
        phone: cust.phone,
        _source: 'partner_customer',
        _partner_name:  cust.partner_name,
        _partner_email: cust.partner_email,
        _tenant_id:     cust.tenant_id,
      };
    }
    return null;
  };
}
