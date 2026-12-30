export interface MetrosResponse {
  [metro: string]: string[];
}

export interface Club {
  id: number;
  name: string;
  short_name: string;
  url: string;
  status: string;
  num_holes: number;
  year_founded: number;
  address: {
    city: string;
    state: string;
    county: string;
  };
  phones: Array<{
    label: string;
    number: string;
  }>;
}

export interface SearchMeta {
  total_count: number;
  total_pages: number;
  current_page: number;
  per_page: number;
}

export interface ClubSearchResponse {
  clubs: Club[];
  meta: SearchMeta;
}

let metrosPromise: Promise<MetrosResponse> | null = null;

export function fetchMetros(baseUrl: string): Promise<MetrosResponse> {
  if (!metrosPromise) {
    metrosPromise = fetch(`${baseUrl}/api/metros.json`).then((response) => {
      if (!response.ok) throw new Error(`Failed to fetch metros: ${response.status}`);
      return response.json() as Promise<MetrosResponse>;
    });
  }
  return metrosPromise;
}

export async function searchClubs(
  baseUrl: string,
  query: { counties?: string; metros?: string },
  page = 1,
  perPage = 20,
): Promise<ClubSearchResponse> {
  const params = new URLSearchParams({
    page: String(page),
    per_page: String(perPage),
  });

  if (query.metros) {
    params.set("metros", query.metros);
  } else if (query.counties) {
    params.set("counties", query.counties);
  }

  const response = await fetch(`${baseUrl}/api/clubs/search.json?${params}`);
  if (!response.ok) throw new Error(`Failed to search clubs: ${response.status}`);

  return response.json();
}

export interface EventClub {
  id: number;
  name: string;
  short_name: string | null;
  city: string | null;
  state: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface EventOrganization {
  short_name: string;
  name: string;
  logo_url: string;
}

export interface CoreEvent {
  id: number;
  name: string;
  organization_name: string;
  starts_on: string;
  ends_on: string | null;
  usga: boolean;
  mens: boolean;
  womens: boolean;
  min_age: number | null;
  max_age: number | null;
  min_handicap: number | null;
  max_handicap: number | null;
  registration_starts_at: string | null;
  registration_ends_at: string | null;
  registration_url: string | null;
  entry_form_url: string | null;
  pairings_results_url: string | null;
  cancelled: boolean;
  notice: string | null;
  clubs: EventClub[] | null;
  /** The organization's logo, then USGA's for a USGA qualifier. */
  logos: string[];
}

export interface EventSearchResponse {
  events: CoreEvent[];
  meta: {
    total_count: number;
    years: number[];
    organizations: EventOrganization[];
  };
}

export async function searchEvents(
  baseUrl: string,
  query: { year?: string } = {},
): Promise<EventSearchResponse> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value) params.set(key, value);
  }
  const response = await fetch(`${baseUrl}/api/events/search.json?${params}`);
  if (!response.ok) throw new Error(`Failed to search events: ${response.status}`);
  return response.json();
}

export type ZipCentroids = Record<string, [number, number]>;

/** ZIP code centers for Ohio and its neighbors, fetched once for distance search. */
export async function fetchZipCentroids(baseUrl: string): Promise<ZipCentroids> {
  const response = await fetch(`${baseUrl}/api/zip-centroids.json`);
  if (!response.ok) throw new Error(`Failed to load ZIP codes: ${response.status}`);
  return response.json();
}
