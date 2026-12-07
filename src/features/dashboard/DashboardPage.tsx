import type { DashboardPageProps } from "./dashboardTypes";

type OverviewProps = {
  data: Pick<
    DashboardPageProps["data"],
    "campaignCards" | "metricCards" | "selectedCampaignName"
  >;
  actions: Pick<
    DashboardPageProps["actions"],
    "openCreatorDatabase" | "selectCampaignCard" | "selectMetricCard"
  >;
};

export function DashboardPage({ data, actions }: OverviewProps) {
  const { campaignCards, metricCards, selectedCampaignName } = data;

  return (
    <>
      <div className="page-header">
        <div>
          <p className="eyebrow">每日跟进</p>
          <h1>今日工作台</h1>
          <p>选择统计卡片或产品项目，打开对应的达人跟进队列。</p>
        </div>
        <button type="button" onClick={actions.openCreatorDatabase}>
          打开达人数据库
        </button>
      </div>
      <section className="dashboard-grid" aria-label="今日概览">
        {metricCards.map((card) => (
          <button
            type="button"
            key={card.label}
            className="metric-card"
            onClick={() => actions.selectMetricCard(card)}
          >
            <span>{card.label}</span>
            <strong>{card.value}</strong>
            <small>{selectedCampaignName}</small>
          </button>
        ))}
      </section>
      <section className="campaign-overview">
        <div className="section-heading">
          <div>
            <h2>产品项目概览</h2>
            <p className="muted">
              按产品 Campaign 分离达人、样品、视频履约和失败风险。
            </p>
          </div>
        </div>
        <div className="campaign-card-grid">
          {campaignCards.map((campaign) => (
            <button
              type="button"
              key={campaign.value}
              className="campaign-card"
              aria-label={campaign.ariaLabel}
              onClick={() => actions.selectCampaignCard(campaign.value)}
            >
              <span className="product-badge">{campaign.label}</span>
              <strong>
                总合作记录 / 总达人数：{campaign.creatorCount} 位达人
              </strong>
              <div className="campaign-metrics">
                <span>
                  进行中 <b>{campaign.activeCount}</b>
                </span>
                <span>
                  今日需跟进 <b>{campaign.todayFollowUp}</b>
                </span>
                <span>
                  高优先级 <b>{campaign.highPriority}</b>
                </span>
                <span>
                  样品运输中 <b>{campaign.inTransit}</b>
                </span>
                <span>
                  到货待拍 <b>{campaign.deliveredPending}</b>
                </span>
                <span>
                  已发布视频 <b>{campaign.postedVideos}</b>
                </span>
                <span>
                  已完成 <b>{campaign.completed}</b>
                </span>
                <span>
                  已失败 <b>{campaign.failed}</b>
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
