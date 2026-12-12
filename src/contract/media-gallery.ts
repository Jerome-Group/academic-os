export const galleryRoot = "Media Gallery";
export const galleryWeekPaths = Array.from(
  { length: 13 },
  (_, index) => `${galleryRoot}/Week ${index + 1}`,
);
export const galleryStructure = [galleryRoot, ...galleryWeekPaths].map(
  (path) => [path, "directory"] as const,
);
