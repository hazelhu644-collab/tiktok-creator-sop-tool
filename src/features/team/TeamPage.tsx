import type { TeamPageProps } from "./teamTypes";

/** "12:03" rather than a full ISO string, which nobody reads as a time. */
function syncedAtLabel(syncedAt: string | undefined): string {
  if (!syncedAt) return "";
  const when = new Date(syncedAt);
  if (Number.isNaN(when.getTime())) return "";
  return when.toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function TeamPage({ data, uiState, actions }: TeamPageProps) {
  const { seats, canManageMembers, sync } = data;

  return (
    <>
      <div className="page-header">
        <div>
          <p className="eyebrow">系统设置</p>
          <h1>团队协作</h1>
          <p>
            把达人分给具体的人，各自只处理自己的队列，跟进记录里留下是谁做的。
          </p>
        </div>
      </div>

      <section className="panel compact-panel">
        <div className="section-heading">
          <div>
            <h2>当前身份</h2>
            <p className="muted">
              这台电脑现在以谁的身份在操作。生成话术、更新状态、归档都会记在这个人名下。
            </p>
          </div>
          <label>
            当前成员
            <select
              aria-label="当前成员"
              value={data.members.find((member) => member.isCurrent)?.id ?? ""}
              onChange={(event) => actions.setCurrentMember(event.target.value)}
            >
              {data.members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}（{member.roleLabel}）
                </option>
              ))}
            </select>
          </label>
        </div>
        {/* This paragraph has to track reality: before sync, the permissions
            are a division of labour; with sync on, 查看全部达人 is a rule the
            database keeps. Saying the stronger thing while it is not yet true
            would be the worst of the two. */}
        <p className="muted">
          {sync.state === "synced"
            ? "达人数据已经在云端共用，「查看全部达人」由数据库强制，关掉之后他在任何设备上都取不到别人的达人。其余权限仍然是界面上的分工。"
            : "达人数据还只存在这台电脑上，这里的权限决定每个人看到和能点什么，还不是账号级别的强制隔离。登录账号并开启云端同步后，同一份数据才会真正多人共用。"}
        </p>
      </section>

      <section className="panel compact-panel">
        <div className="section-heading">
          <div>
            <h2>云端同步</h2>
            <p className="muted">
              {sync.state === "synced"
                ? `${sync.message}${syncedAtLabel(sync.syncedAt) ? ` · ${syncedAtLabel(sync.syncedAt)}` : ""}`
                : sync.message}
            </p>
          </div>
          {sync.state !== "off" && sync.state !== "needs-choice" && (
            <button
              type="button"
              className="secondary"
              onClick={actions.syncNow}
              disabled={sync.state === "syncing"}
            >
              {sync.state === "syncing" ? "同步中…" : "立即同步"}
            </button>
          )}
        </div>

        {sync.state === "needs-choice" && (
          <div className="inline-warning">
            <strong>第一次同步，需要你决定用哪一份数据。</strong>
            <span>
              这台电脑有 {data.localCreatorCount} 条达人，团队云端也有数据。
              两边没有共同的起点，自动合并会拼出一份谁都没有过的名单，所以这一步必须你来定。
              <strong>先导出一份 CSV 备份再决定。</strong>
            </span>
            <button
              type="button"
              className="secondary"
              onClick={actions.exportBackup}
            >
              先导出 CSV 备份
            </button>
            <button type="button" onClick={actions.uploadLocalAsStart}>
              用本机数据作为团队起点
            </button>
            <button
              type="button"
              className="secondary danger"
              onClick={actions.adoptCloudAsStart}
            >
              用团队云端数据替换本机
            </button>
          </div>
        )}

        {sync.state === "offline" && (
          <p className="muted">
            改动都留在这台电脑上，不会丢。网络恢复后会自动补传。
          </p>
        )}

        {sync.state === "synced" && Boolean(sync.conflicts) && (
          <p className="warning-text">
            有 {sync.conflicts} 条记录同时被两个人改过，保留了较新的那一版。
            如果结果不对，在达人数据库里翻一下跟进历史。
          </p>
        )}
      </section>

      <section className="panel compact-panel">
        <div className="section-heading">
          <div>
            <h2>套餐与席位</h2>
            <p className="muted">
              当前套餐：{data.planLabel}，席位 {seats.used} / {seats.limit}。
            </p>
          </div>
        </div>
        {seats.limit <= 1 ? (
          <p className="ai-status">
            个人套餐只有你自己一个席位。需要把达人分给同事跟进，升级到团队套餐后
            可以添加成员并逐项分配权限。
          </p>
        ) : (
          <p className="muted">
            还可以添加 {seats.remaining} 位成员。移除成员会释放席位，历史记录里
            他做过的跟进仍然保留。
          </p>
        )}
      </section>

      <section className="panel table-panel">
        <div className="section-heading">
          <div>
            <h2>成员与权限</h2>
            <p className="muted">
              老板拥有全部权限，且不可移除。员工的权限由老板逐项勾选。
            </p>
          </div>
        </div>

        {canManageMembers && (
          <div className="settings-form">
            <label>
              成员名字
              <input
                aria-label="成员名字"
                value={uiState.newMemberName}
                onChange={(event) =>
                  actions.setNewMemberName(event.target.value)
                }
                placeholder="例如：小林"
              />
            </label>
            <label>
              邮箱（开云端同步时必填）
              <input
                aria-label="成员邮箱"
                value={uiState.newMemberEmail}
                onChange={(event) =>
                  actions.setNewMemberEmail(event.target.value)
                }
                placeholder="他注册账号用的邮箱，用来认领席位"
              />
            </label>
            <div className="inline-actions">
              <button
                type="button"
                onClick={actions.addMember}
                disabled={seats.full}
              >
                添加成员
              </button>
            </div>
            {uiState.error && <p className="error">{uiState.error}</p>}
          </div>
        )}

        <div className="table-wrap">
          <table className="ops-table">
            <thead>
              <tr>
                <th>成员</th>
                <th>角色</th>
                <th>负责达人</th>
                {data.assignablePermissions.map((permission) => (
                  <th key={permission.id} title={permission.helper}>
                    {permission.label}
                  </th>
                ))}
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {data.members.map((member) => (
                <tr key={member.id}>
                  <td>
                    <input
                      aria-label={`成员名字：${member.name}`}
                      value={member.name}
                      onChange={(event) =>
                        actions.renameMember(member.id, event.target.value)
                      }
                      disabled={!canManageMembers}
                    />
                    {member.isCurrent && (
                      <span className="mini-badge">当前身份</span>
                    )}
                    {member.email && (
                      <small className="muted">{member.email}</small>
                    )}
                  </td>
                  <td>{member.roleLabel}</td>
                  <td>{member.assignedCount}</td>
                  {data.assignablePermissions.map((permission) => (
                    <td key={permission.id}>
                      <input
                        type="checkbox"
                        aria-label={`${member.name}：${permission.label}`}
                        checked={
                          member.role === "owner" ||
                          member.permissions.includes(permission.id)
                        }
                        disabled={member.role === "owner" || !canManageMembers}
                        onChange={() =>
                          actions.togglePermission(member.id, permission.id)
                        }
                      />
                    </td>
                  ))}
                  <td>
                    {member.role === "owner" ? (
                      <span className="muted">—</span>
                    ) : (
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => actions.removeMember(member.id)}
                        disabled={!canManageMembers}
                      >
                        移除
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="muted">
          未指派的达人有 {data.unassignedCount}{" "}
          位，只有能查看全部达人的人看得到。
          在达人数据库里选中若干达人，可以批量指派负责人。
        </p>
      </section>
    </>
  );
}
