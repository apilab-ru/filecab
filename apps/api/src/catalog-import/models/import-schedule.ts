/** The daily start time of the scheduled catalog jobs, in UTC. */
export interface ImportSchedule {
  enabled: boolean;
  hourUtc: number;
  minuteUtc: number;
}
