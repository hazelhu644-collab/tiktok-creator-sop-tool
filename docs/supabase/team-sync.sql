-- 团队云端同步：建表、行级安全、席位限制
--
-- 第 2 段（共 2 段）。在 Supabase → SQL Editor 里整段粘贴执行。
--
-- 先跑同目录下的 profiles-plan.sql，再跑这个。顺序不能反：下面的席位触发器
-- 要读 profiles.plan 和 profiles.seats，那两列不存在时这段会报错。
--
-- 这段 SQL 做三件事：
--   1. 建 teams / team_members / creators / campaigns 四张表
--   2. 打开行级安全，让「查看全部达人」这条权限由数据库强制，而不是界面自觉
--   3. 加一个触发器，超出席位就插不进新成员
--
-- 关于 payload 这一列：达人和产品项目整条以 jsonb 存。这是刻意的 ——
-- 达人这个结构一个月里长出了平台、轮次、负责人三批新字段，每加一个字段
-- 就改一次表结构、写一次迁移，对一个两三人用的工具是纯负担。数据库在这里
-- 的职责是「可靠地共享 + 控制谁能看见」，不是做报表。需要被 SQL 查询或者
-- 被权限规则用到的字段（assignee_id）才单独拎出来成列。

-- ---------------------------------------------------------------- 表

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null default '我的团队',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 一个账号只开一个团队：老板买的是一份工具，不是一个平台。
create unique index if not exists teams_owner_unique on public.teams (owner_id);

create table if not exists public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  -- 应用自己生成的成员 id。不用 uuid 主键，是因为达人行里存的就是这个 id，
  -- 本地先有成员、后有账号，两边必须对得上。
  id text not null,
  -- 成员登录之后才绑上自己的账号。在他第一次登录之前是 null ——
  -- 老板先把人和权限配好，人再来认领，这个顺序不能反过来。
  user_id uuid references auth.users (id) on delete set null,
  name text not null,
  email text not null default '',
  role text not null default 'member' check (role in ('owner', 'member')),
  permissions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  -- 移除成员是打标记不是删行：达人行和跟进历史里还指着这个 id，
  -- 删掉就变成一堆没有名字的孤儿记录。
  removed_at timestamptz,
  primary key (team_id, id)
);

create index if not exists team_members_user on public.team_members (user_id)
  where removed_at is null;

create table if not exists public.creators (
  team_id uuid not null references public.teams (id) on delete cascade,
  id text not null,
  -- 单独成列，因为「查看全部达人」这条权限要靠它在数据库里过滤。
  assignee_id text not null default '',
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  -- 删除也要能同步出去，所以是打标记。
  deleted_at timestamptz,
  primary key (team_id, id)
);

create index if not exists creators_team_updated
  on public.creators (team_id, updated_at desc);

create table if not exists public.campaigns (
  team_id uuid not null references public.teams (id) on delete cascade,
  id text not null,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  deleted_at timestamptz,
  primary key (team_id, id)
);

create index if not exists campaigns_team_updated
  on public.campaigns (team_id, updated_at desc);

-- ------------------------------------------------------- 权限判断函数
--
-- 全部是 security definer：策略本身要查 team_members，而 team_members 上
-- 又有策略，直接写会无限递归。security definer 的函数不走调用者的行级安全，
-- 递归就断在这里。每个都锁死 search_path，避免被搜索路径劫持。

create or replace function public.is_team_member(team uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.team_members m
     where m.team_id = team and m.user_id = auth.uid() and m.removed_at is null
  )
$$;

create or replace function public.is_team_owner(team uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.teams t
     where t.id = team and t.owner_id = auth.uid()
  )
$$;

create or replace function public.my_member_id(team uuid)
returns text language sql stable security definer set search_path = public as $$
  select m.id from public.team_members m
   where m.team_id = team and m.user_id = auth.uid() and m.removed_at is null
   limit 1
$$;

-- 老板永远看得到全部；员工看勾没勾「查看全部达人」。
create or replace function public.can_view_all_creators(team uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select m.role = 'owner' or m.permissions ? 'view_all_creators'
      from public.team_members m
     where m.team_id = team and m.user_id = auth.uid() and m.removed_at is null
     limit 1
  ), false)
$$;

-- ------------------------------------------------------------ 行级安全

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.creators enable row level security;
alter table public.campaigns enable row level security;

drop policy if exists teams_read on public.teams;
create policy teams_read on public.teams for select
  using (owner_id = auth.uid() or public.is_team_member(id));

drop policy if exists teams_create on public.teams;
create policy teams_create on public.teams for insert
  with check (owner_id = auth.uid());

drop policy if exists teams_update on public.teams;
create policy teams_update on public.teams for update
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- 成员名单团队内可见：谁负责哪个达人，得先知道有哪些人。
drop policy if exists members_read on public.team_members;
create policy members_read on public.team_members for select
  using (public.is_team_owner(team_id) or public.is_team_member(team_id));

-- 但只有老板能改名单和权限。这条是整个权限模型的地基：
-- 员工要是能改自己的 permissions，那所有权限都等于没有。
drop policy if exists members_write on public.team_members;
create policy members_write on public.team_members for all
  using (public.is_team_owner(team_id))
  with check (public.is_team_owner(team_id));

-- 达人：团队内，且「看得到全部」或者「就是指派给我的」。
-- 未指派的达人只有能看全部的人看得到 —— 和界面上的规则一致：
-- 未指派是老板的待办箱，不是谁都能翻的池子。
drop policy if exists creators_read on public.creators;
create policy creators_read on public.creators for select
  using (
    public.is_team_member(team_id)
    and (
      public.can_view_all_creators(team_id)
      or assignee_id = public.my_member_id(team_id)
    )
  );

drop policy if exists creators_write on public.creators;
create policy creators_write on public.creators for all
  using (
    public.is_team_member(team_id)
    and (
      public.can_view_all_creators(team_id)
      or assignee_id = public.my_member_id(team_id)
    )
  )
  with check (
    public.is_team_member(team_id)
    and (
      public.can_view_all_creators(team_id)
      or assignee_id = public.my_member_id(team_id)
    )
  );

-- 产品项目是整个团队的共同设定，团队内都看得到。
-- 谁能改仍然由界面上的「修改产品项目设置」权限管 —— 数据库这一层只保证
-- 不跨团队，改不改得动是同一批行，SQL 分不出「改」和「跟进」的区别。
drop policy if exists campaigns_read on public.campaigns;
create policy campaigns_read on public.campaigns for select
  using (public.is_team_member(team_id));

drop policy if exists campaigns_write on public.campaigns;
create policy campaigns_write on public.campaigns for all
  using (public.is_team_member(team_id))
  with check (public.is_team_member(team_id));

-- -------------------------------------------------------------- 席位

-- 席位以 profiles.seats 为准。卖团队套餐的时候把 seats 填成实际卖出的数字，
-- 留空按 5 算 —— 这个 5 和前端的 VITE_TEAM_PLAN_SEATS 默认值是两处，
-- 改了一处记得改另一处，或者干脆每单都把 seats 填上，就没有这个问题。
create or replace function public.enforce_team_seats()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  seat_limit integer;
  used integer;
begin
  if new.removed_at is not null then
    return new;
  end if;

  select case
           when p.plan = 'team' then coalesce(p.seats, 5)
           else 1
         end
    into seat_limit
    from public.teams t
    join public.profiles p on p.id = t.owner_id
   where t.id = new.team_id;

  select count(*) into used
    from public.team_members m
   where m.team_id = new.team_id
     and m.removed_at is null
     and m.id is distinct from new.id;

  if used >= coalesce(seat_limit, 1) then
    raise exception '席位已用完（% 个）。升级套餐或移除一位成员后再添加。', seat_limit
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists team_members_seat_limit on public.team_members;
create trigger team_members_seat_limit
  before insert or update on public.team_members
  for each row execute function public.enforce_team_seats();
