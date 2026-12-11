-- Paytm VyapaarPulse AI: idempotent schema and demo seed.
-- Run the complete script in Supabase Dashboard -> SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.merchants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  owner_name text not null default 'Merchant',
  shop_name text not null default 'My Shop',
  category text not null default 'Kirana',
  city text not null default '',
  upi_id text not null default '',
  credit_limit integer not null default 25000,
  score_bonus integer not null default 0,
  soundbox_active boolean not null default true,
  repeat_customer_pct integer not null default 62,
  bank_name text,
  bank_last4 text,
  bank_ifsc text,
  bank_balance numeric(14,2) not null default 24500,
  -- App-only demo verification PIN hash; never a real UPI PIN.
  demo_pin_hash text,
  created_at timestamptz not null default now()
);

-- Repair older/incomplete merchants tables.
alter table public.merchants add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.merchants add column if not exists owner_name text not null default 'Merchant';
alter table public.merchants add column if not exists shop_name text not null default 'My Shop';
alter table public.merchants add column if not exists category text not null default 'Kirana';
alter table public.merchants add column if not exists city text not null default '';
alter table public.merchants add column if not exists upi_id text not null default '';
alter table public.merchants add column if not exists credit_limit integer not null default 25000;
alter table public.merchants add column if not exists score_bonus integer not null default 0;
alter table public.merchants add column if not exists soundbox_active boolean not null default true;
alter table public.merchants add column if not exists repeat_customer_pct integer not null default 62;
alter table public.merchants add column if not exists bank_name text;
alter table public.merchants add column if not exists bank_last4 text;
alter table public.merchants add column if not exists bank_ifsc text;
alter table public.merchants add column if not exists bank_balance numeric(14,2) not null default 24500;
alter table public.merchants add column if not exists demo_pin_hash text;
alter table public.merchants add column if not exists created_at timestamptz not null default now();
create unique index if not exists merchants_user_id_unique_idx on public.merchants(user_id) where user_id is not null;

create table if not exists public.daily_sales (
  id bigint generated always as identity primary key,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  day date not null,
  amount integer not null default 0,
  txns integer not null default 0,
  unique (merchant_id, day)
);
create table if not exists public.bills (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  supplier text,
  total integer not null default 0,
  bill_date date,
  bill_hash text not null,
  verified boolean not null default false,
  handwritten boolean not null default false,
  raw jsonb,
  created_at timestamptz not null default now()
);
create index if not exists bills_hash_idx on public.bills(merchant_id, bill_hash);
create table if not exists public.loans (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  bill_id uuid references public.bills(id),
  principal integer not null,
  fee integer not null,
  total_repayable integer not null,
  outstanding integer not null,
  status text not null default 'active' check (status in ('active','cancelled','closed')),
  consent_at timestamptz not null,
  cooling_off_until timestamptz not null,
  kfs jsonb not null,
  created_at timestamptz not null default now()
);

create or replace function public.record_qr_sale(p_merchant_id uuid, p_amount numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_day date := current_date;
  v_deduction numeric(14,2) := 0;
  v_loan_id uuid;
  v_outstanding integer;
  v_new_balance numeric(14,2);
begin
  if p_amount is null or p_amount <= 0 or p_amount > 1000000 then raise exception 'Invalid payment amount'; end if;
  if not exists (select 1 from public.merchants where id = p_merchant_id) then raise exception 'Merchant not found'; end if;
  select id, outstanding into v_loan_id, v_outstanding
    from public.loans where merchant_id = p_merchant_id and status = 'active'
    order by created_at desc limit 1 for update;
  if v_loan_id is not null then v_deduction := least(v_outstanding, round(p_amount * 0.10, 2)); end if;
  insert into public.daily_sales(merchant_id, day, amount, txns)
    values (p_merchant_id, v_day, round(p_amount)::integer, 1)
    on conflict (merchant_id, day) do update
      set amount = public.daily_sales.amount + excluded.amount,
          txns = public.daily_sales.txns + excluded.txns;
  update public.merchants set bank_balance = coalesce(bank_balance, 0) + p_amount - v_deduction
    where id = p_merchant_id returning bank_balance into v_new_balance;
  if v_loan_id is not null then
    update public.loans
      set outstanding = greatest(0, outstanding - v_deduction)::integer,
          status = case when outstanding - v_deduction <= 0 then 'closed' else 'active' end
      where id = v_loan_id;
  end if;
  return jsonb_build_object('bank_balance', v_new_balance, 'deduction', v_deduction, 'loan_id', v_loan_id);
end;
$$;
revoke all on function public.record_qr_sale(uuid, numeric) from public;
grant execute on function public.record_qr_sale(uuid, numeric) to service_role;

alter table public.merchants enable row level security;
alter table public.daily_sales enable row level security;
alter table public.bills enable row level security;
alter table public.loans enable row level security;
drop policy if exists "merchant reads own profile" on public.merchants;
create policy "merchant reads own profile" on public.merchants for select to authenticated using (auth.uid() = user_id);
drop policy if exists "merchant reads own sales" on public.daily_sales;
create policy "merchant reads own sales" on public.daily_sales for select to authenticated
  using (exists (select 1 from public.merchants m where m.id = merchant_id and m.user_id = auth.uid()));
drop policy if exists "merchant reads own bills" on public.bills;
create policy "merchant reads own bills" on public.bills for select to authenticated
  using (exists (select 1 from public.merchants m where m.id = merchant_id and m.user_id = auth.uid()));
drop policy if exists "merchant reads own loans" on public.loans;
create policy "merchant reads own loans" on public.loans for select to authenticated
  using (exists (select 1 from public.merchants m where m.id = merchant_id and m.user_id = auth.uid()));

insert into public.merchants (
  id, owner_name, shop_name, category, city, upi_id, credit_limit,
  soundbox_active, repeat_customer_pct, bank_name, bank_last4, bank_balance
) values (
  '00000000-0000-0000-0000-000000000001', 'Ramesh Sharma',
  'Sharma Brass & Kirana', 'Kirana', 'Moradabad', 'sharmabrass@paytm',
  15000, true, 64, 'State Bank of India', '4821', 24500
)
on conflict (id) do update set
  owner_name = excluded.owner_name, shop_name = excluded.shop_name,
  category = excluded.category, city = excluded.city, upi_id = excluded.upi_id,
  bank_name = excluded.bank_name, bank_last4 = excluded.bank_last4;

insert into public.daily_sales(merchant_id, day, amount, txns)
select '00000000-0000-0000-0000-000000000001', d::date,
  case when d::date = current_date - 11 then 0 else round(
    4500 * (case extract(dow from d)
      when 0 then 1.15 when 1 then 0.85 when 2 then 0.9 when 3 then 0.95
      when 4 then 1.0 when 5 then 1.1 else 1.25 end)
    * (1 + sin(extract(epoch from d) / 86400 * 12.9898) * 0.12)
  )::integer end,
  case when d::date = current_date - 11 then 0 else 38 + (extract(day from d)::integer % 17) end
from generate_series(current_date - 29, current_date, interval '1 day') as d
on conflict (merchant_id, day) do nothing;
