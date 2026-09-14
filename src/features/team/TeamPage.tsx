import type { TeamPageProps } from "./teamTypes";

export function TeamPage({ data, uiState, actions }: TeamPageProps) {
  const { seats, canManageMembers } = data;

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
        <p className="muted">
          现阶段达人数据还存在各自的浏览器里，这里的权限决定每个人看到和能点什么，
          还不是账号级别的强制隔离。云端同步上线后，同一份数据才会真正多人共用。
        </p>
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
              邮箱（可选）
              <input
                aria-label="成员邮箱"
                value={uiState.newMemberEmail}
                onChange={(event) =>
                  actions.setNewMemberEmail(event.target.value)
                }
                placeholder="云端同步上线后用来发邀请"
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
