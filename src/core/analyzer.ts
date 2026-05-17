import type { AnalyzerProvider, InspectionReport } from "./types.js";

export class AnalyzerPipeline {
  constructor(private readonly providers: AnalyzerProvider[] = []) {}

  async run(report: InspectionReport): Promise<InspectionReport> {
    let current = report;
    for (const provider of this.providers) {
      current = await provider.analyze(current);
    }
    return current;
  }
}

export const ruleBasedProvider: AnalyzerProvider = {
  name: "rule-based",
  analyze(report) {
    return report;
  }
};
