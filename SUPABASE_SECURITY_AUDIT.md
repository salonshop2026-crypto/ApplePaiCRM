# Comprehensive PostgreSQL & Supabase Security Audit Report â€” G-SPIRIT Salon CRM

**Audit Target**: G-SPIRIT Salon CRM Database Migration & Demo Data Provisioning
**Engineered Files**: `supabase_consolidated_migration_SECURE.sql` & `supabase_demo_seed_SECURE.sql`
**Security Classification**: CONFIDENTIAL / RESTRICTED
**Auditor**: Senior Supabase & PostgreSQL Security Architecture Team

---

## 1. Executive Summary

A comprehensive, end-to-end security audit was conducted on the Supabase schema and demo seeding architecture for the G-SPIRIT Salon CRM. The audit identified and resolved critical architectural and policy-level vulnerabilities, most notably:
1. **Direct Exposure of Sensitive KYC & Identity Documents**: Unrestricted table-level `SELECT` grants previously allowed authenticated callers to read sensitive government identity documents (`aadhaar_doc_url`, `pan_doc_url`, `aadhaar_number`, `pan_number`).
2. **Horizontal Staff Data Leakage**: Coworkers within the same branch could previously query fellow stylists' Aadhaar numbers, PAN numbers, private documents, and commission credits.
3. **Privilege Escalation & Manager Jurisdiction Overlap**: Branch managers previously shared RLS read clauses that allowed querying administrative profiles, and lacked hard enforcement against altering branch manager IDs or ratings.
4. **Client-Side E-Commerce Tampering**: Public order submission allowed client payloads to spoof paid statuses, manipulate line item pricing, and inject cross-branch products into carts.

All identified vulnerabilities have been remediated in `supabase_consolidated_migration_SECURE.sql` and `supabase_demo_seed_SECURE.sql` using a multi-layered defense model combining **dedicated private document registry tables**, **automated trigger-based document offloading & in-place masking**, **tightened RLS policies**, and **column-level grant restrictions**.

---

## 2. Vulnerability Remediation Matrix

| Vulnerability ID | Severity | Affected Object / Policy | Description & Attack Vector | Remediation Applied | Remaining Risk / Note |
|---|---|---|---|---|---|
| **SEC-01** | **CRITICAL** | `public.profiles` (`GRANT SELECT`) | Authenticated table `SELECT` grant exposed Aadhaar/PAN doc URLs and numbers to any caller matching an RLS policy. | Created `profile_private_documents` table. Trigger `trg_sanitize_and_offload_profile_documents` clears URLs from `profiles` and masks numbers (`XXXX-XXXX-1234`). | None in DB. Clients needing raw KYC must query secure table via Admin or Owner session. |
| **SEC-02** | **HIGH** | `public.staff_members` (`staff_members_admin_manager_isolation`) | Staff shared a blanket RLS policy allowing all coworkers in a branch to read each other's Aadhaar, PAN, private docs, and commission credits. | Created `staff_private_documents`. Split RLS into `admin_manager_select`, `coworker_select` (operational fields only), and `admin_manager_modify`. Trigger masks numbers and clears URLs. | None. Stylists only see coworker names, roles, and shift availability. |
| **SEC-03** | **HIGH** | `public.profiles` (`profiles_select_policy`) | Branch managers could read Super Admin and Admin profiles assigned to the same branch. | Tightened `profiles_select_policy` to require `and role in ('STAFF', 'CUSTOMER')` for managers. | None. Managers can only inspect staff and customer profiles in their salon branch. |
| **SEC-04** | **HIGH** | `public.store_orders` (`trg_validate_store_order_header`) | Anonymous checkout allowed passing `payment_status: 'completed'` to simulate order payment without verification. | `trg_validate_store_order_header` forces `order_status := 'pending'` and `payment_status := 'pending'` on public order creation. | Payment gateway webhook must use service-role to update payment status upon verification. |
| **SEC-05** | **HIGH** | `public.store_order_items` (`trg_validate_store_order_item`) | Malicious clients could inject arbitrary `price` (e.g., â‚¹1.00) or order items from other salon branches into the cart. | `trg_validate_store_order_item` overrides client price with `store_products.price`, validates positive stock, and verifies `product.shop_id = order.shop_id`. | Catalog prices must be maintained accurately by managers. |
| **SEC-06** | **MEDIUM** | `public.shops` (`trg_enforce_shops_update_protection`) | Managers could attempt to modify `manager_id`, `owner_name`, `rating`, or branch identity. | `trg_enforce_shops_update_protection` blocks managers from altering `manager_id`, `owner_name`, `rating`, `id`, or `created_at`. | None. Branch reassignment is restricted to Super Admin / Admin. |
| **SEC-07** | **MEDIUM** | `storage.objects` (`private_documents`) | Staff members lacked dedicated folder ownership in private storage bucket; bucket read rules were coarse. | Updated storage policies: Admins read all; Managers read `'shop_' \|\| shop_id`; Staff read and upload strictly to `'user_' \|\| auth.uid()`. | Enforce folder naming convention in frontend document uploader. |
| **SEC-08** | **MEDIUM** | `shops` & `staff_members` (Anonymous Grants) | Public storefront visitors could query internal manager emails, phone numbers, and staff document fields. | Revoked blanket anonymous SELECT. Granted column-level SELECT on storefront-safe columns only. | Anonymous scrapers cannot enumerate staff credentials or manager contact information. |
| **SEC-09** | **MEDIUM** | `public.reconcile_demo_profiles()` | Demo reconciliation function could be abused to hijack roles if callable by arbitrary authenticated users. | Revoked from `PUBLIC, anon, authenticated`; granted to `service_role, postgres`. Requires `SUPER_ADMIN` context if run in user session. Whitelisted to exact 8 demo accounts. | Cannot be exploited by third-party users signing up through public Auth. |
| **SEC-10** | **LOW** | Spring Boot Backend Tables | Potential conflict between frontend 22 Supabase tables and Spring Boot's 7 JPA entities. | Documented clean separation. Spring Boot uses dedicated tables (`shop_info`, `shop_user`, etc.) managed via JDBC connection. | Ensure Spring Boot uses database password or service credentials, never anon key. |

---

## 3. In-Depth Vulnerability Analysis & Technical Solutions

### SEC-01 & SEC-02: Private Document & KYC Isolation Architecture
- **Problem**: In PostgreSQL, Row-Level Security filters **rows**, but does not redact **columns**. If an authenticated user is granted `SELECT` on a table and matches an RLS policy, PostgreSQL returns all columns requested in the query. Storing sensitive KYC document URLs (`aadhaar_doc_url`, `pan_doc_url`, `private_doc_url`) in `public.profiles` and `public.staff_members` meant that any authorized reader could extract download URLs for confidential identity proofs.
- **Remediation**:
  1. Created two isolated registry tables: `public.profile_private_documents` and `public.staff_private_documents`.
  2. Implemented `BEFORE INSERT OR UPDATE` triggers (`trg_sanitize_and_offload_profile_documents` and `trg_sanitize_and_offload_staff_documents`):
     - Automatically intercepts raw document URLs and unmasked IDs and stores them in the secure registry.
     - Sets `aadhaar_doc_url := null` and `pan_doc_url := null` on the public tables.
     - Automatically masks `aadhaar_number` to `XXXX-XXXX-1234` and `pan_number` to `XXXXX1234X`.
  3. Configured RLS on the document registries:
     - Stylists can **only** query their own personal document record (`profile_user_id = auth.uid()`).
     - Branch Managers can query staff records within their assigned branch.
     - Admins have complete audit visibility.
     - Public and anonymous access is completely revoked.

### SEC-03: Multi-Tenant Branch Manager Containment
- **Problem**: In the previous migration draft, `profiles_select_policy` allowed a manager to read any profile sharing their `shop_id`. If an administrator had their `shop_id` set to that branch, the branch manager could read the administrator's profile metadata.
- **Remediation**: Tightened `profiles_select_policy` to include `and role in ('STAFF', 'CUSTOMER')`. Managers can now only inspect staff and customer accounts within their operational branch.

### SEC-04 & SEC-05: Store Order Payment & Pricing Integrity
- **Problem**: In public e-commerce workflows, client-side code in `PublicPortal.tsx` submitted orders directly to Supabase PostgREST. Intercepting network traffic allowed attackers to submit `payment_status = 'completed'` or modify item unit prices.
- **Remediation**:
  1. Trigger `trg_validate_store_order_header` intercepts anonymous/non-admin order creation and forces `order_status := 'pending'` and `payment_status := 'pending'`.
  2. Trigger `trg_validate_store_order_item` forces `new.price := v_product.price`, retrieving the unit price directly from `public.store_products`. It also checks active stock and verifies that `product.shop_id = order.shop_id`.
  3. Trigger `trg_sync_store_order_total` automatically recalculates `total_amount = sum(quantity * price)` after any item modification.

---

## 4. Verification & Testing Matrix

| Test Scenario | Executing Role | Target Table / Function | Expected Result | Pass Criteria |
|---|---|---|---|---|
| **Read Sensitive KYC as Coworker** | Authenticated Stylist A (`role = 'STAFF'`) | `public.staff_members` (Stylist B) | `aadhaar_doc_url` is `NULL`, `aadhaar_number` is masked (`XXXX-XXXX-...`). | No raw documents or unmasked numbers exposed. |
| **Query Staff Private Document Registry** | Authenticated Stylist A (`role = 'STAFF'`) | `public.staff_private_documents` | Returns **0 rows** when querying Stylist B's ID. | Cross-coworker document theft is physically blocked by RLS. |
| **Self Role Escalation Attempt** | Authenticated User (`role = 'CUSTOMER'`) | `public.profiles` (`UPDATE role = 'ADMIN'`) | Throws exception: `"Unauthorized: Non-admin users cannot alter account role"`. | Role privilege escalation blocked. |
| **Cross-Shop Inventory Access** | Manager of Branch 1 (`shop_id = 1`) | `public.inventory_items` (`WHERE shop_id = 2`) | Returns **0 rows** or throws RLS permission violation. | Multi-tenant branch isolation fully enforced. |
| **Spoof Paid Order Status** | Anonymous User (`anon`) | `public.store_orders` (`INSERT payment_status = 'completed'`) | Trigger mutates row to `payment_status = 'pending'`. | Public checkout cannot self-declare payment completion. |
| **Spoof Cart Product Price** | Anonymous User (`anon`) | `public.store_order_items` (`INSERT price = 1.00`) | Trigger overrides price to catalog price (e.g. â‚¹450.00). | Client price manipulation neutralized. |
| **Inject Foreign Branch Product** | Anonymous User (`anon`) | `public.store_order_items` (`product.shop_id != order.shop_id`) | Throws exception: `"Cross-shop product violation"`. | Cross-branch cart injection blocked. |
| **Unauthorized Reconcile Call** | Authenticated User (`role = 'CUSTOMER'`) | `public.reconcile_demo_profiles()` | Throws error: `"permission denied for function reconcile_demo_profiles"`. | Privilege reconciliation restricted to postgres/service_role. |

---

## 5. Safe Operational Guidelines & Remaining Integration Considerations

1. **Payment Gateway Webhook Integration**:
   - Because `trg_validate_store_order_header` forces `payment_status := 'pending'`, the client frontend cannot mark orders as paid.
   - When integrating Razorpay, Stripe, or UPI, an authenticated backend API or a Supabase Edge Function utilizing the `service_role` key must update `payment_status = 'completed'` after cryptographic signature validation.
2. **Document Upload Protocol**:
   - When uploading staff identity proofs via Supabase Storage, upload to:
     - `private_documents/user_<uid>/` for staff self-service uploads.
     - `private_documents/shop_<shopId>/` for manager/admin batch uploads.
3. **Database Execution Order**:
   - Always run `supabase_consolidated_migration_SECURE.sql` first.
   - Then run `supabase_demo_seed_SECURE.sql`.
   - Never expose `service_role` secret keys in client-side `.env` files.
