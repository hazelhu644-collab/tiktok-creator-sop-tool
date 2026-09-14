-- 第 1 段（共 2 段）：给 profiles 加套餐和席位两列
--
-- Supabase → SQL Editor → 新建 query → 整段粘贴 → Run。
-- 跑完再跑 team-sync.sql，顺序不能反：那个文件里的席位触发器要读这两列。
--
-- 重复执行是安全的。
--
-- 跑之前和跑之后，「一切正常」的表现是一样的：这两列不存在时，工具把所有人
-- 当成个人套餐，登录照常。所以跑完记得按运营手册「一点六」把要升级的买家
-- 那一行的 plan 改成 team。

alter table public.profiles
  add column if not exists plan text not null default 'personal',
  add column if not exists seats integer;

-- 只允许这两个值，免得手滑写成 'Team' 之类的，前端会当成个人套餐处理，
-- 而你以为已经开通了。
alter table public.profiles
  drop constraint if exists profiles_plan_check;
alter table public.profiles
  add constraint profiles_plan_check check (plan in ('personal', 'team'));
