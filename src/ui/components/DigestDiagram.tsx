import {
  ArrowDown,
  ArrowRight,
  Info,
} from "lucide-react";
import type {
  DiagramType,
  DigestArgumentDiagram,
  DigestBarGroup,
  DigestBarsDiagram,
  DigestBeforeAfterDiagram,
  DigestCausalDiagram,
  DigestCompareDiagram,
  DigestDiagram,
  DigestFlowDiagram,
  DigestNoneDiagram,
  DigestRelationsDiagram,
} from "../../shared/digest";

export function diagramFullLabel(
  diagram: DigestDiagram,
  articleTypeLabel: string,
): string {
  switch (diagram.type) {
    case "compare":
      return "比較表 + 数値バー";
    case "bars":
      return "数値バー";
    case "causal":
      return "因果チェーン + 年表";
    case "flow":
      return "縦フローチャート";
    case "before_after":
      return "Before / After";
    case "argument":
      return "論点マップ";
    case "relations":
      return "関係リスト";
    case "none":
      return `図解なし: ${articleTypeLabel || "読み物"}`;
  }
}

export function diagramShortLabel(type: DiagramType): string {
  switch (type) {
    case "compare":
      return "比較+バー";
    case "bars":
      return "数値バー";
    case "causal":
      return "因果+年表";
    case "flow":
      return "縦フロー";
    case "before_after":
      return "B / A";
    case "argument":
      return "論点マップ";
    case "relations":
      return "関係リスト";
    case "none":
      return "図なし";
  }
}

export function typePillTone(type: DiagramType): string {
  switch (type) {
    case "causal":
    case "argument":
      return " digest-type-pill--coral";
    case "before_after":
    case "relations":
      return " digest-type-pill--neutral";
    case "none":
      return " digest-type-pill--fallback";
    default:
      return "";
  }
}

function formatBarValue(value: number, unit?: string): string {
  const formatted = value.toLocaleString("ja-JP", {
    maximumFractionDigits: 2,
  });
  if (!unit) return formatted;
  const separator = /^[a-zA-Z]/.test(unit) ? " " : "";
  return `${formatted}${separator}${unit}`;
}

function DiagramHead({
  label,
  unit,
}: {
  label: string;
  unit?: string;
}) {
  return (
    <div className="digest-diagram-head">
      <span className="digest-diagram-label">{label}</span>
      {unit ? <span className="digest-diagram-unit">{unit}</span> : null}
    </div>
  );
}

function CiteNote({ quote }: { quote?: string }) {
  if (!quote) return null;
  return <div className="digest-cite-note">引用: {quote}</div>;
}

function BarGroups({ groups }: { groups: DigestBarGroup[] }) {
  return (
    <>
      {groups.map((group, groupIndex) => {
        const maxValue = Math.max(
          1,
          ...group.items.map((item) => Math.abs(item.value)),
        );
        return (
          <div key={`${group.title ?? "bar"}-${groupIndex}`}>
            {group.title ? (
              <p
                className={`digest-bar-group-title${
                  groupIndex > 0 ? " digest-bar-group-title--spaced" : ""
                }`}
              >
                {group.title}
                {group.unit ? `（${group.unit}）` : ""}
              </p>
            ) : null}
            <div className="digest-bar-list">
              {group.items.map((item, itemIndex) => {
                const width = Math.max(
                  4,
                  Math.round((Math.abs(item.value) / maxValue) * 100),
                );
                return (
                  <div
                    key={`${item.label}-${itemIndex}`}
                    className={`digest-bar-row${
                      item.highlight ? " is-best" : ""
                    }`}
                  >
                    <div className="digest-bar-row-meta">
                      <span className="digest-bar-name">{item.label}</span>
                      <span className="digest-bar-val">
                        {formatBarValue(item.value, item.unit ?? group.unit)}
                      </span>
                    </div>
                    <div className="digest-bar-track">
                      <div
                        className={`digest-bar-fill${
                          item.highlight ? " digest-bar-fill--teal" : ""
                        }`}
                        style={{ width: `${width}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </>
  );
}

function CompareDiagram({ diagram }: { diagram: DigestCompareDiagram }) {
  const citeQuote =
    diagram.rows.find((row) => row.quote)?.quote ??
    diagram.bars[0]?.items[0]?.quote;
  return (
    <div className="digest-diagram">
      <DiagramHead label={diagram.label} unit={diagram.unit} />
      <div className="digest-table-wrap">
        <table className="digest-cmp-table">
          <thead>
            <tr>
              <th scope="col" />
              {diagram.columns.map((column) => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {diagram.rows.map((row, rowIndex) => (
              <tr
                key={`${row.label}-${rowIndex}`}
                className={row.focus ? "is-focus" : undefined}
              >
                <td>{row.label}</td>
                {diagram.columns.map((_, cellIndex) => (
                  <td key={cellIndex}>{row.cells[cellIndex] ?? ""}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {diagram.bars.length > 0 ? <BarGroups groups={diagram.bars} /> : null}
      <CiteNote quote={citeQuote} />
    </div>
  );
}

function BarsDiagram({ diagram }: { diagram: DigestBarsDiagram }) {
  const citeQuote = diagram.groups[0]?.items[0]?.quote;
  return (
    <div className="digest-diagram">
      <DiagramHead label={diagram.label} unit={diagram.unit} />
      <BarGroups groups={diagram.groups} />
      <CiteNote quote={citeQuote} />
    </div>
  );
}

function CausalDiagram({ diagram }: { diagram: DigestCausalDiagram }) {
  return (
    <div className="digest-diagram">
      <DiagramHead label={diagram.label} unit={diagram.unit} />
      {diagram.chain.length > 0 ? (
        <div className="digest-chain-list">
          {diagram.chain.map((node, index) => {
            const role =
              index === 0 && node.role === "middle" ? "origin" : node.role;
            return (
              <div key={`${node.text}-${index}`}>
                <div
                  className={`digest-chain-node${
                    role === "origin"
                      ? " digest-chain-node--origin"
                      : role === "impact"
                        ? " digest-chain-node--impact"
                        : ""
                  }`}
                >
                  <span className="digest-chain-role">{node.label}</span>
                  <span className="digest-chain-text">{node.text}</span>
                </div>
                {index < diagram.chain.length - 1 ? (
                  <div className="digest-chain-arrow" aria-hidden="true">
                    <ArrowDown size={12} strokeWidth={1.8} />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
      {diagram.timeline.length > 0 ? (
        <div className="digest-tl-box">
          <p className="digest-tl-heading">縦タイムライン</p>
          <div className="digest-tl-list">
            {diagram.timeline.map((point, index) => (
              <div
                key={`${point.time}-${index}`}
                className="digest-tl-row"
              >
                <span
                  className={`digest-tl-dot${
                    point.tone === "warn"
                      ? " digest-tl-dot--warn"
                      : point.tone === "ok"
                        ? " digest-tl-dot--ok"
                        : ""
                  }`}
                  aria-hidden="true"
                />
                <span className="digest-tl-time">{point.time}</span>
                <span className="digest-tl-desc">{point.text}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      <CiteNote quote={diagram.quotes[0]} />
    </div>
  );
}

function FlowDiagram({ diagram }: { diagram: DigestFlowDiagram }) {
  return (
    <div className="digest-diagram">
      <DiagramHead label={diagram.label} unit={diagram.unit} />
      <div className="digest-flow-list">
        {diagram.steps.map((step, index) => (
          <div key={`${step.title}-${index}`}>
            <div
              className={`digest-flow-step${
                step.key ? " digest-flow-step--key" : ""
              }`}
            >
              <span className="digest-flow-num">{index + 1}</span>
              <div className="digest-flow-body">
                <div className="digest-flow-title">{step.title}</div>
                {step.sub ? (
                  <div className="digest-flow-sub">{step.sub}</div>
                ) : null}
              </div>
            </div>
            {index < diagram.steps.length - 1 ? (
              <div className="digest-flow-connector" aria-hidden="true">
                <ArrowDown size={12} strokeWidth={1.8} />
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function BeforeAfterDiagram({
  diagram,
}: {
  diagram: DigestBeforeAfterDiagram;
}) {
  return (
    <div className="digest-diagram">
      <DiagramHead label={diagram.label} unit={diagram.unit} />
      <div className="digest-ba-list">
        {diagram.items.map((item, index) => (
          <div key={`${item.topic}-${index}`} className="digest-ba-item">
            <div className="digest-ba-topic">{item.topic}</div>
            <div className="digest-ba-grid">
              <div className="digest-ba-cell digest-ba-cell--before">
                <span className="digest-ba-tag">BEFORE</span>
                {item.before}
              </div>
              <span className="digest-ba-arrow" aria-hidden="true">
                <ArrowRight size={13} strokeWidth={2} />
              </span>
              <div className="digest-ba-cell digest-ba-cell--after">
                <span className="digest-ba-tag">AFTER</span>
                {item.after}
              </div>
            </div>
          </div>
        ))}
      </div>
      <CiteNote quote={diagram.quotes[0]} />
    </div>
  );
}

function ArgumentDiagram({ diagram }: { diagram: DigestArgumentDiagram }) {
  return (
    <div className="digest-diagram">
      <DiagramHead label={diagram.label} unit={diagram.unit} />
      <div className="digest-arg-claim">
        <span className="digest-arg-pill digest-arg-pill--claim">主張</span>
        <div className="digest-arg-claim-text">{diagram.claim}</div>
      </div>
      <div className="digest-arg-cols">
        <div className="digest-arg-box">
          <span className="digest-arg-pill digest-arg-pill--pro">
            根拠（推す側）
          </span>
          {diagram.evidence.length > 0 ? (
            <ul className="digest-arg-list">
              {diagram.evidence.map((item, index) => (
                <li key={`${item}-${index}`}>{item}</li>
              ))}
            </ul>
          ) : (
            <p className="digest-arg-empty">記載なし</p>
          )}
        </div>
        <div className="digest-arg-box digest-arg-box--con">
          <span className="digest-arg-pill digest-arg-pill--con">
            反論・懸念
          </span>
          {diagram.counterpoints.length > 0 ? (
            <ul className="digest-arg-list">
              {diagram.counterpoints.map((item, index) => (
                <li key={`${item}-${index}`}>{item}</li>
              ))}
            </ul>
          ) : (
            <p className="digest-arg-empty">記載なし</p>
          )}
        </div>
      </div>
      <div className="digest-arg-verdict">
        <strong>筆者の線引き:</strong> {diagram.verdict}
      </div>
      <CiteNote quote={diagram.quotes[0]} />
    </div>
  );
}

function RelationsDiagram({ diagram }: { diagram: DigestRelationsDiagram }) {
  return (
    <div className="digest-diagram">
      <DiagramHead label={diagram.label} unit={diagram.unit} />
      <div className="digest-ent-list">
        {diagram.items.map((item, index) => (
          <div key={`${item.from}-${item.to}-${index}`} className="digest-ent-card">
            <div className="digest-ent-flow">
              <span className="digest-ent-node">{item.from}</span>
              <ArrowRight
                className="digest-ent-arrow"
                size={11}
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span
                className={`digest-ent-rel${
                  item.tone === "coral" ? " digest-ent-rel--coral" : ""
                }`}
              >
                {item.relation}
              </span>
              <ArrowRight
                className="digest-ent-arrow"
                size={11}
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span className="digest-ent-node">{item.to}</span>
            </div>
            {item.note ? <p className="digest-ent-note">{item.note}</p> : null}
          </div>
        ))}
      </div>
      <CiteNote quote={diagram.quotes[0]} />
    </div>
  );
}

function NoneDiagram({ diagram }: { diagram: DigestNoneDiagram }) {
  return (
    <div className="digest-fallback-box">
      <blockquote className="digest-fallback-quote">
        {diagram.quote}
      </blockquote>
      <ul className="digest-fallback-points">
        {diagram.points.map((point, index) => (
          <li key={`${point}-${index}`}>{point}</li>
        ))}
      </ul>
      <div className="digest-fallback-reason">
        <Info
          className="digest-fallback-reason-icon"
          size={16}
          strokeWidth={1.7}
          aria-hidden="true"
        />
        <span>
          <strong>なぜ図にしなかったか:</strong> {diagram.reason}
        </span>
      </div>
    </div>
  );
}

export function DigestDiagramView({ diagram }: { diagram: DigestDiagram }) {
  switch (diagram.type) {
    case "compare":
      return <CompareDiagram diagram={diagram} />;
    case "bars":
      return <BarsDiagram diagram={diagram} />;
    case "causal":
      return <CausalDiagram diagram={diagram} />;
    case "flow":
      return <FlowDiagram diagram={diagram} />;
    case "before_after":
      return <BeforeAfterDiagram diagram={diagram} />;
    case "argument":
      return <ArgumentDiagram diagram={diagram} />;
    case "relations":
      return <RelationsDiagram diagram={diagram} />;
    case "none":
      return <NoneDiagram diagram={diagram} />;
  }
}
