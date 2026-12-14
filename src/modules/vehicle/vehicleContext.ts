export type VehicleSource = "hp_web" | "nhtsa_vpic" | "cache" | "manual";

export interface VehicleContext {
  vin?: string;
  confirmed?: boolean;
  source: VehicleSource;
  make: string;
  model: string;
  year?: string | number;
  generation?: string;
  engine?: string;
  fuel?: string;
  displacement?: string;
  power?: string;
  transmission?: string;
  retrievedAt: string;
  /** Lien de consultation stable fourni par la passerelle HP-Web. */
  catalogUrl?: string;
  technicalData?: Record<string, unknown>;
}

export interface VehicleSearchQuery {
  vin?: string;
  make?: string;
  model?: string;
  year?: string | number;
  engine?: string;
  q?: string;
}

export interface VehicleDataGateway {
  lookup(query: VehicleSearchQuery): Promise<VehicleContext[]>;
}
