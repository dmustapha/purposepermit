const pattern = /(?:^|[^A-Za-z0-9_.])mean_biomarker_score=([01](?:\.\d{1,6})?)(?=\r?\n|$)/g;

export function reduceAlgorithmLog(raw: string): { name: "result.json"; content: string } {
  const matches = [...raw.matchAll(pattern)];
  if (matches.length !== 1) throw new Error("algorithm log lacks one bounded aggregate");
  const value = Number(matches[0][1]);
  if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error("aggregate is out of range");
  return {
    name: "result.json",
    content: JSON.stringify({
      schemaVersion: "purpose-permit/result/v1",
      analysisId: "biomarker.mean.v1",
      metric: "mean_biomarker_score",
      value,
      unit: "normalized score",
    }),
  };
}
