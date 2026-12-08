export interface TheatreDirectoryEntry {
  id: string;
  theatreName: string;
  theatreLocation: string;
  city: string;
  chain: string;
  category: "multiplex" | "regional";
}

/**
 * Verified real Chennai cinemas extracted from District's Chennai cinema
 * directory (https://www.district.in/movies/cinemas-in-chennai) and active
 * Chennai listings. Names are normalized cleanly (without temporary sponsor
 * prefixes or screen-tech marketing suffixes) so both District and TicketNew
 * theatre matching succeed reliably.
 */
export const CHENNAI_THEATRES: TheatreDirectoryEntry[] = [
  // --- PVR / INOX / Sathyam / Luxe / Escape / Palazzo ---
  { id: "1022244", theatreName: "PVR Sathyam", theatreLocation: "Royapettah", city: "Chennai", chain: "PVR", category: "multiplex" },
  { id: "1022257", theatreName: "PVR Escape Express Avenue", theatreLocation: "Royapettah", city: "Chennai", chain: "PVR", category: "multiplex" },
  { id: "1022274", theatreName: "PVR Palazzo Nexus Vijaya Mall", theatreLocation: "Vadapalani", city: "Chennai", chain: "PVR", category: "multiplex" },
  { id: "1022304", theatreName: "PVR VR Mall", theatreLocation: "Anna Nagar", city: "Chennai", chain: "PVR", category: "multiplex" },
  { id: "1022258", theatreName: "PVR Ampa Skywalk Mall", theatreLocation: "Aminjikarai", city: "Chennai", chain: "PVR", category: "multiplex" },
  { id: "1022271", theatreName: "PVR Grand Mall", theatreLocation: "Velachery", city: "Chennai", chain: "PVR", category: "multiplex" },
  { id: "1022276", theatreName: "PVR Grand Galada Mall", theatreLocation: "Pallavaram", city: "Chennai", chain: "PVR", category: "multiplex" },
  { id: "1022289", theatreName: "PVR Aerohub", theatreLocation: "Meenambakkam Airport", city: "Chennai", chain: "PVR", category: "multiplex" },
  { id: "1022292", theatreName: "PVR Heritage RSL", theatreLocation: "ECR Uthandi", city: "Chennai", chain: "PVR", category: "multiplex" },
  { id: "1022266", theatreName: "PVR Perambur Spectrum Mall", theatreLocation: "Perambur", city: "Chennai", chain: "PVR", category: "multiplex" },
  { id: "1020784", theatreName: "PVR SKLS Galaxy Mall", theatreLocation: "Red Hills", city: "Chennai", chain: "PVR", category: "multiplex" },
  { id: "1020779", theatreName: "INOX Phoenix Market City", theatreLocation: "Velachery", city: "Chennai", chain: "INOX", category: "multiplex" },
  { id: "1020778", theatreName: "INOX The Marina Mall OMR", theatreLocation: "Egatoor", city: "Chennai", chain: "INOX", category: "multiplex" },
  { id: "1020774", theatreName: "INOX Chennai Citi Centre", theatreLocation: "Mylapore", city: "Chennai", chain: "INOX", category: "multiplex" },
  { id: "1020773", theatreName: "INOX National", theatreLocation: "Virugambakkam", city: "Chennai", chain: "INOX", category: "multiplex" },

  // --- AGS / Cinepolis / Miraj / MovieMax ---
  { id: "10183", theatreName: "AGS Cinemas", theatreLocation: "T. Nagar", city: "Chennai", chain: "AGS Cinemas", category: "multiplex" },
  { id: "10185", theatreName: "AGS Cinemas OMR", theatreLocation: "Navlur", city: "Chennai", chain: "AGS Cinemas", category: "multiplex" },
  { id: "10184", theatreName: "AGS Cinemas", theatreLocation: "Villivakkam", city: "Chennai", chain: "AGS Cinemas", category: "multiplex" },
  { id: "10186", theatreName: "AGS Cinemas", theatreLocation: "Maduravoyal", city: "Chennai", chain: "AGS Cinemas", category: "multiplex" },
  { id: "9505", theatreName: "Cinepolis BSR Mall OMR", theatreLocation: "Thoraipakkam", city: "Chennai", chain: "Cinepolis", category: "multiplex" },
  { id: "1030432", theatreName: "Miraj Cinemas Sekaran Mall", theatreLocation: "Perumbakkam", city: "Chennai", chain: "Miraj", category: "multiplex" },
  { id: "1102281", theatreName: "MovieMax PR Mall", theatreLocation: "Wall Tax Road", city: "Chennai", chain: "MovieMax", category: "multiplex" },

  // --- Popular Chennai Standalone & Regional Theatres ---
  { id: "4891", theatreName: "Vettri Theatres", theatreLocation: "Chrompet", city: "Chennai", chain: "Vettri", category: "regional" },
  { id: "5059", theatreName: "Kamala Cinemas", theatreLocation: "Vadapalani", city: "Chennai", chain: "Kamala", category: "regional" },
  { id: "1037033", theatreName: "Sangam Cinemas", theatreLocation: "Kilpauk", city: "Chennai", chain: "Sangam", category: "regional" },
  { id: "1042615", theatreName: "EGA Cinemas", theatreLocation: "Kilpauk", city: "Chennai", chain: "EGA Cinemas", category: "regional" },
  { id: "1036962", theatreName: "Casino Cinemas", theatreLocation: "Mount Road", city: "Chennai", chain: "Casino Cinemas", category: "regional" },
  { id: "1010362", theatreName: "Woodlands Complex", theatreLocation: "Royapettah", city: "Chennai", chain: "Woodlands", category: "regional" },
  { id: "1037502", theatreName: "Idream Cinemas", theatreLocation: "Royapuram", city: "Chennai", chain: "IDREAM", category: "regional" },
  { id: "1042635", theatreName: "Rakki", theatreLocation: "Ambattur", city: "Chennai", chain: "Rakki Cinemas", category: "regional" },
  { id: "1042465", theatreName: "Murugan Cinemas", theatreLocation: "Ambattur", city: "Chennai", chain: "Murugan Cinemas", category: "regional" },
  { id: "1037507", theatreName: "Varadaraja Cinemas", theatreLocation: "Chitlapakkam", city: "Chennai", chain: "Varadaraja", category: "regional" },
  { id: "1041392", theatreName: "M.R. Theatre", theatreLocation: "Tambaram", city: "Chennai", chain: "Arvind Theatre", category: "regional" },
  { id: "1037511", theatreName: "Sri Ganga Cinemas", theatreLocation: "Kolathur", city: "Chennai", chain: "Sri Ganga", category: "regional" },
  { id: "1096730", theatreName: "S.K Cinemas", theatreLocation: "Alandur", city: "Chennai", chain: "SK Merlin", category: "regional" },
  { id: "1096729", theatreName: "Mahalakshmi Talkies M Cinemas", theatreLocation: "Purasawalkam", city: "Chennai", chain: "SK Merlin", category: "regional" },
  { id: "1102588", theatreName: "Jothi Theatre", theatreLocation: "St. Thomas Mount", city: "Chennai", chain: "Ramdass", category: "regional" },
  { id: "4248", theatreName: "Ganesh Cinemas", theatreLocation: "Anakaputhur", city: "Chennai", chain: "Independent", category: "regional" },
  { id: "3910", theatreName: "Velco Cinemas", theatreLocation: "Anakaputhur", city: "Chennai", chain: "Velco", category: "regional" },
  { id: "3960", theatreName: "Bharath Theatre", theatreLocation: "Washermenpet", city: "Chennai", chain: "Independent", category: "regional" },
  { id: "3981", theatreName: "Nadhamuni Cinema", theatreLocation: "Villivakkam", city: "Chennai", chain: "Independent", category: "regional" },
  { id: "4232", theatreName: "Sri Shanmuga", theatreLocation: "Moolakadai", city: "Chennai", chain: "Independent", category: "regional" },
  { id: "1101398", theatreName: "Sri Pandian", theatreLocation: "Moolakadai", city: "Chennai", chain: "Sri Pandian", category: "regional" },
  { id: "1102177", theatreName: "Amirtham Cinema", theatreLocation: "Tiruvottiyur", city: "Chennai", chain: "Amirtham", category: "regional" },
  { id: "1030504", theatreName: "Meenakshi Cinemas", theatreLocation: "Manali", city: "Chennai", chain: "Independent", category: "regional" },
  { id: "43338", theatreName: "Sree Lakshmi Cinemas", theatreLocation: "Thiruninravur", city: "Chennai", chain: "Independent", category: "regional" },
  { id: "3972", theatreName: "Sri Venkateswara Talkies", theatreLocation: "Thiruvallur", city: "Chennai", chain: "Independent", category: "regional" },
  { id: "1102122", theatreName: "Seven Screen's Cinemas", theatreLocation: "Kilambakkam", city: "Chennai", chain: "Seven Screens", category: "regional" },
  { id: "1101384", theatreName: "MVR Cinemas", theatreLocation: "Guduvanchery", city: "Chennai", chain: "MVR Cinemas", category: "regional" },
  { id: "28925", theatreName: "Sri Venkateswara Theatre", theatreLocation: "Guduvanchery", city: "Chennai", chain: "Sri Venkateswara", category: "regional" },
  { id: "1049666", theatreName: "Kannappa Cinemas", theatreLocation: "Padappai", city: "Chennai", chain: "Kannappa", category: "regional" },
  { id: "1102078", theatreName: "Santhalinga Cinemas", theatreLocation: "Oragadam", city: "Chennai", chain: "Santhalinga", category: "regional" },
  { id: "1102406", theatreName: "MK Cinemas Multiplex", theatreLocation: "Sriperumbudur", city: "Chennai", chain: "SMK Cinemas", category: "regional" },
  { id: "1102434", theatreName: "Ram Dass Cinemas", theatreLocation: "Sunguvarchatram", city: "Chennai", chain: "Ramdass", category: "regional" },
];

export function getKnownTheatresForCity(city: string): TheatreDirectoryEntry[] {
  const norm = city.trim().toLowerCase();
  if (norm === "chennai" || norm === "madras") {
    return CHENNAI_THEATRES;
  }
  return [];
}
