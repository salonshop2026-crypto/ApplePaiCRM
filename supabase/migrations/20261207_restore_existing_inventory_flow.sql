-- Restore the established inventory experience after the transactional
-- inventory rollout. The review marker was intended only for a one-time
-- migration audit, but legacy rows remained blocked even though their
-- existing stock balances were already in active use by this salon.
--
-- This migration deliberately does not change stock, opened stock, prices,
-- links, or order data. It only releases the stale review gate so the normal
-- inventory screen and atomic store-order completion flow can be used.

begin;

update public.inventory_items
set stock_review_required = false,
    updated_at = now()
where stock_review_required is true;

update public.purchases
set stock_review_required = false,
    updated_at = now()
where stock_review_required is true;

notify pgrst, 'reload schema';

commit;
