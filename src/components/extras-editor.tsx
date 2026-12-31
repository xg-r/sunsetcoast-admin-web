"use client";

import { Button } from "@/components/ui";
import { formatWon } from "@/lib/format";
import type { ExtraSettleTo, ManagementFeeExtra, ManagementFeeExtraItem } from "@/lib/types";

/** 추가요금 항목. 바베큐·추가인원은 현장 사장님 몫이 기본, 기타는 정산 대상을 직접 고른다 */
export const extraItems: Record<ManagementFeeExtraItem, { label: string; unitPrice: number | null; perNight: boolean; settleTo: ExtraSettleTo | null }> = {
  BBQ: { label: "바베큐", unitPrice: 30000, perNight: false, settleTo: "SITE" },
  EXTRA_PERSON: { label: "추가인원", unitPrice: 20000, perNight: true, settleTo: "SITE" },
  OTHER: { label: "기타", unitPrice: null, perNight: false, settleTo: null },
};

const itemKeys = Object.keys(extraItems) as ManagementFeeExtraItem[];

export const settleToLabel: Record<ExtraSettleTo, string> = { SITE: "현장 사장님", US: "우리" };

/** 추가요금 한 건 요약: "추가인원 2명 × 1박", "바베큐 1회" */
export function extraSummary(e: Pick<ManagementFeeExtra, "item" | "quantity" | "nights" | "memo">): string {
  if (e.item === "EXTRA_PERSON") return `추가인원 ${e.quantity}명 × ${e.nights ?? "-"}박`;
  if (e.item === "BBQ") return `바베큐 ${e.quantity}회`;
  return `${e.memo ?? "기타"}${e.quantity > 1 ? ` × ${e.quantity}` : ""}`;
}

export interface ExtraDraft {
  key: number;
  roomId: number | null;
  item: ManagementFeeExtraItem;
  /** null이면 아직 고르지 않음 */
  settleTo: ExtraSettleTo | null;
  quantity: string;
  unitPrice: string;
  /** null이면 예약 박수를 따라간다 */
  nights: string | null;
  memo: string;
  /** 이미 현장에 이체한 요금이라 고칠 수 없음 */
  locked: boolean;
}

/** 편집 중인 추가요금 줄의 React key */
let draftSeq = 0;

export function newExtraDraft(item: ManagementFeeExtraItem, roomId: number | null = null): ExtraDraft {
  const meta = extraItems[item];
  return {
    key: ++draftSeq,
    roomId,
    item,
    settleTo: meta.settleTo,
    quantity: "1",
    unitPrice: String(meta.unitPrice ?? ""),
    nights: null,
    memo: "",
    locked: false,
  };
}

/** 저장된 추가요금 → 편집 줄. 예약 박수와 같은 박수는 예약 박수를 따라가게 둔다 */
export function extraDraftFrom(e: ManagementFeeExtra, roomId: number, stayNights: number | null, feePaid: boolean): ExtraDraft {
  const locked = feePaid && e.settleTo === "SITE";
  return {
    key: ++draftSeq,
    roomId,
    item: e.item,
    settleTo: e.settleTo,
    quantity: String(e.quantity),
    unitPrice: String(e.unitPrice),
    nights: !locked && e.nights === stayNights ? null : e.nights === null ? null : String(e.nights),
    memo: e.memo ?? "",
    locked,
  };
}

const nightsOf = (d: ExtraDraft, stayNights: number) => (d.nights === null ? stayNights : Number(d.nights || 0));

export function extraAmountOf(d: ExtraDraft, stayNights: number): number {
  return Number(d.unitPrice || 0) * Number(d.quantity || 0) * (extraItems[d.item].perNight ? nightsOf(d, stayNights) : 1);
}

export function extraProblem(d: ExtraDraft, stayNights: number): string | null {
  if (!(Number(d.quantity) > 0)) return "수량을 입력해 주세요";
  if (!(Number(d.unitPrice) > 0)) return "단가를 입력해 주세요";
  if (extraItems[d.item].perNight && !(nightsOf(d, stayNights) > 0)) return "박수를 입력해 주세요";
  if (d.item === "OTHER" && !d.memo.trim()) return "내용을 적어 주세요";
  if (d.settleTo === null) return "정산 대상을 골라 주세요";
  return null;
}

/** 정산 대상별 합계 */
export function extraTotals(drafts: ExtraDraft[], stayNights: number): { site: number; ours: number } {
  const sum = (to: ExtraSettleTo) => drafts.filter((d) => d.settleTo === to).reduce((s, d) => s + extraAmountOf(d, stayNights), 0);
  return { site: sum("SITE"), ours: sum("US") };
}

/** API로 보낼 모양 */
export function extraPayload(d: ExtraDraft, stayNights: number) {
  return {
    item: d.item,
    settleTo: d.settleTo,
    quantity: Number(d.quantity),
    unitPrice: Number(d.unitPrice),
    nights: extraItems[d.item].perNight ? nightsOf(d, stayNights) : null,
    memo: d.memo.trim() || null,
  };
}

const digits = (v: string) => v.replace(/\D/g, "");
const input = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-right focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100";

/** 추가요금 목록 편집. 줄마다 항목·수량·단가와 정산 대상(현장 사장님 / 우리)을 고른다 */
export function ExtrasEditor({
  drafts,
  onChange,
  stayNights,
  rooms = [],
}: {
  drafts: ExtraDraft[];
  onChange: (update: (prev: ExtraDraft[]) => ExtraDraft[]) => void;
  /** 예약 박수 (추가인원 박수의 기본값) */
  stayNights: number;
  /** 여러 객실 예약이면 객실을 고른다 */
  rooms?: { id: number; label: string }[];
}) {
  const update = (key: number, patch: Partial<ExtraDraft>) => onChange((prev) => prev.map((d) => (d.key === key ? { ...d, ...patch } : d)));

  return (
    <div className="space-y-3">
      {drafts.map((d) => {
        const meta = extraItems[d.item];
        const problem = extraProblem(d, stayNights);
        return (
          <fieldset key={d.key} disabled={d.locked} className="min-w-0 rounded-lg border border-slate-200 p-3 disabled:bg-slate-50">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={d.item}
                onChange={(e) => {
                  const item = e.target.value as ManagementFeeExtraItem;
                  update(d.key, { item, unitPrice: String(extraItems[item].unitPrice ?? ""), nights: null, settleTo: extraItems[item].settleTo });
                }}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm font-medium focus:border-brand-500 focus:outline-none"
                aria-label="항목"
              >
                {itemKeys.map((k) => (
                  <option key={k} value={k}>
                    {extraItems[k].label}
                  </option>
                ))}
              </select>
              {rooms.length > 1 && (
                <select
                  value={d.roomId ?? ""}
                  onChange={(e) => update(d.key, { roomId: Number(e.target.value) })}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm focus:border-brand-500 focus:outline-none"
                  aria-label="객실"
                >
                  {rooms.map((room) => (
                    <option key={room.id} value={room.id}>
                      {room.label}
                    </option>
                  ))}
                </select>
              )}
              <span className="ml-auto text-sm font-semibold">{formatWon(extraAmountOf(d, stayNights))}</span>
              {!d.locked && (
                <button
                  type="button"
                  onClick={() => onChange((prev) => prev.filter((x) => x.key !== d.key))}
                  className="rounded-md px-2 py-1 text-xs text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  aria-label="이 항목 지우기"
                >
                  삭제
                </button>
              )}
            </div>
            <div className={`mt-2 grid gap-2 ${meta.perNight ? "grid-cols-3" : "grid-cols-2"}`}>
              <label className="block text-xs text-slate-500">
                {d.item === "EXTRA_PERSON" ? "인원" : "수량"}
                <input inputMode="numeric" value={d.quantity} onChange={(e) => update(d.key, { quantity: digits(e.target.value) })} className={`mt-1 ${input}`} />
              </label>
              {meta.perNight && (
                <label className="block text-xs text-slate-500">
                  박수
                  <input
                    inputMode="numeric"
                    value={d.nights ?? String(stayNights)}
                    onChange={(e) => update(d.key, { nights: digits(e.target.value) })}
                    className={`mt-1 ${input}`}
                  />
                </label>
              )}
              <label className="block text-xs text-slate-500">
                단가{meta.perNight ? " (1박 1인)" : ""}
                <input inputMode="numeric" value={d.unitPrice} onChange={(e) => update(d.key, { unitPrice: digits(e.target.value) })} className={`mt-1 ${input}`} />
              </label>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2" role="group" aria-label="정산 대상">
              <span className="text-xs text-slate-500">정산 대상</span>
              {(["SITE", "US"] as ExtraSettleTo[]).map((to) => (
                <button
                  key={to}
                  type="button"
                  aria-pressed={d.settleTo === to}
                  onClick={() => update(d.key, { settleTo: to })}
                  className={`rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                    d.settleTo === to ? "border-brand-500 bg-brand-50 font-semibold text-brand-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {settleToLabel[to]}
                </button>
              ))}
              {d.settleTo && (
                <span className="text-xs text-slate-400">{d.settleTo === "SITE" ? "관리비와 함께 현장에 이체" : "우리 매출에 포함"}</span>
              )}
            </div>
            <input
              value={d.memo}
              maxLength={255}
              onChange={(e) => update(d.key, { memo: e.target.value })}
              placeholder={d.item === "OTHER" ? "내용 (필수), 예: 숯 추가" : "메모 (선택)"}
              aria-label="추가요금 메모"
              className="mt-2 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
            {d.locked ? (
              <p className="mt-1 text-xs text-slate-500">이미 현장에 입금 완료한 요금이라 바꿀 수 없습니다</p>
            ) : (
              problem && <p className="mt-1 text-xs text-amber-700">{problem}</p>
            )}
          </fieldset>
        );
      })}
      <div className="flex flex-wrap gap-2">
        {itemKeys.map((k) => (
          <Button key={k} size="sm" onClick={() => onChange((prev) => [...prev, newExtraDraft(k, rooms[0]?.id ?? null)])}>
            + {extraItems[k].label}
          </Button>
        ))}
      </div>
    </div>
  );
}
