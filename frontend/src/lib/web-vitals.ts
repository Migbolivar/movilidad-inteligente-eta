import type { Metric } from 'web-vitals';
import { onCLS, onFCP, onINP, onLCP, onTTFB } from 'web-vitals';

function reportMetric(metric: Metric): void {
  // Structured console reporting (no backend endpoint required for MVP).
  console.info('[web-vitals]', {
    name: metric.name,
    value: metric.value,
    rating: metric.rating,
    delta: metric.delta,
    id: metric.id,
    navigationType: metric.navigationType,
  });
}

export function reportWebVitals(): void {
  onCLS(reportMetric);
  onLCP(reportMetric);
  onINP(reportMetric);
  onFCP(reportMetric);
  onTTFB(reportMetric);
}
