export function isContainerVessel(row) {
  return ["PORTACONTENEDOR", "PORTACONTENEDORES"].includes(row.vessel_type?.trim().toUpperCase());
}
