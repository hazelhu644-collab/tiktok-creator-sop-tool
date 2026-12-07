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

  const dailyMetrics = metricCards.filter(
    ({ filterKey }) =>
      filterKey === "follow_up_today" || filterKey === "processed_today",
  );
  const operationalMetrics = metricCards.filter(
    (card) => !dailyMetrics.includes(card),
  );

  function renderMetric(card: (typeof metricCards)[number]) {
    return (
      <button
        type="button"
        key={card.filterKey}
        className="metric-card"
        onClick={() => actions.selectMetricCard(card)}
      >
        <span className="metric-label">{card.label}</span>
        <strong>{card.value}</strong>
        <span className="metric-arrow" aria-hidden="true">
          ↗
        </span>
        <small>{selectedCampaignName}</small>
      </button>
    );
  }

  return (
    <div className="dashboard-overview">
      <section className="overview-hero" aria-label="今日概览">
        <div className="overview-hero-copy">
          <p className="overview-scope">
            <span aria-hidden="true">✦</span> {selectedCampaignName}
          </p>
          <h1>今日工作台</h1>
          <p className="overview-intro">
            先看看谁在等回复，把今天的合作往前推进一点。
          </p>
          <div className="overview-daily-metrics">
            {dailyMetrics.map(renderMetric)}
          </div>
          <button
            type="button"
            className="secondary overview-database-link"
            onClick={actions.openCreatorDatabase}
          >
            打开达人数据库 <span aria-hidden="true">↗</span>
          </button>
        </div>
        <div className="overview-photo">
          <img src="/creator-studio.jpg" alt="" width="840" height="560" />
          <span className="overview-photo-sticker" aria-hidden="true">
            ✦
          </span>
        </div>
      </section>

      <div className="overview-content">
        <section className="campaign-overview">
          <div className="section-heading">
            <div>
              <h2>产品项目概览</h2>
              <p className="muted">
                按产品查看合作进度，点击项目打开跟进队列。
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
                <div className="campaign-card-heading">
                  <div>
                    <strong>{campaign.label}</strong>
                    <span>
                      总合作记录 / 总达人数：{campaign.creatorCount} 位达人
                    </span>
                  </div>
                  <span className="campaign-card-arrow" aria-hidden="true">
                    ↗
                  </span>
                </div>
                <div className="campaign-metrics campaign-metrics-primary">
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
                </div>
                <div className="campaign-metrics campaign-metrics-footer">
                  <span>
                    进行中 <b>{campaign.activeCount}</b>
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
            {campaignCards.length === 0 && (
              <div className="empty-state">当前范围暂无产品项目</div>
            )}
          </div>
        </section>

        <section className="overview-operations" aria-label="运营指标">
          <div className="section-heading">
            <div>
              <h2>运营指标</h2>
              <p className="muted">从样品寄送到视频发布的合作状态。</p>
            </div>
          </div>
          <div className="dashboard-grid">
            {operationalMetrics.map(renderMetric)}
          </div>
        </section>
      </div>
    </div>
  );
}
