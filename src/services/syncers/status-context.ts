import type { StaliResolvedUrls } from "../../utils/stali-urls";

export interface DoctorStatusContext {
  urls?: StaliResolvedUrls;

  bypassCache?: boolean;
}
