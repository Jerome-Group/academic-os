export const priceDate = "2027-01-02";

export const rates = {
  "gpt-6-luna": { input: 0.1, cached: 0.01, write: 0.125, output: 0.5 },
  "gpt-6.3-astra": { input: 8, cached: 0.4, write: 10, output: 40 },
  "gpt-6.2-sol": { input: 2, cached: 0.1, write: 2.5, output: 10 },
};
export function modelLabel(model: string | undefined) {
  return model && Object.hasOwn(rates, model) ? model : "Other / unknown";
}
export type Tokens = {
  input_tokens: number;
  output_tokens: number;
  cached_input_tokens?: number | undefined;
  cache_write_input_tokens?: number | undefined;
  reasoning_output_tokens?: number | undefined;
};
export function estimatedUsd(model: string | undefined, tokens: Tokens) {
  if (
    model !== "gpt-6-luna" &&
    model !== "gpt-6.3-astra" &&
    model !== "gpt-6.2-sol"
  )
    return null;
  const rate = rates[model];
  const {
    input_tokens: input,
    output_tokens: output,
    cached_input_tokens: cached = 0,
    cache_write_input_tokens: write = 0,
  } = tokens;
  const ordinary = input - cached - write;
  if (ordinary < 0 || (tokens.reasoning_output_tokens ?? 0) > output)
    return null;
  const long = input > 272000;
  const reads =
    ordinary * (1000 * rate.input) +
    cached * (1000 * rate.cached) +
    write * (1000 * rate.write);
  return (
    (reads * (long ? 2 : 1) +
      output * (1000 * rate.output) * (long ? 1.5 : 1)) /
    1_000_000_000
  );
}
