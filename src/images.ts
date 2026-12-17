import urls from "./images.json";

/** Images are hosted on UploadThing; upload new ones with `npm run upload-images`. */
export const IMAGE_ORIGIN = "https://uezcely97u.ufs.sh";

export function img(path: string): string {
  const url = (urls as Record<string, string>)[path];
  if (!url) throw new Error(`No hosted image for ${path}`);
  return url;
}
