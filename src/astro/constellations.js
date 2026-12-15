// constellations.js - names and stick figures, so "look north-west" can become
// "it passes just below the Big Dipper".
//
// Stars are named the way the Yale catalogue names them: a Bayer letter
// (Greek letter, brightest-ish first: Alp = alpha, Bet = beta, ...) plus the
// constellation's 3-letter abbreviation. "Alp Lyr" is alpha Lyrae: Vega.
// A figure line can borrow a star from a neighbouring constellation by
// spelling it out in full ("Alp And" in Pegasus' Great Square).
//
// The figures are simplified versions of the usual modern stick figures,
// drawn only for constellations whose shapes are easy to see from a town.

/** All 88 IAU constellations: abbreviation -> name. */
export const CONSTELLATION_NAMES = {
  And: 'Andromeda', Ant: 'Antlia', Aps: 'Apus', Aqr: 'Aquarius', Aql: 'Aquila', Ara: 'Ara', Ari: 'Aries',
  Aur: 'Auriga', Boo: 'Boötes', Cae: 'Caelum', Cam: 'Camelopardalis', Cnc: 'Cancer', CVn: 'Canes Venatici',
  CMa: 'Canis Major', CMi: 'Canis Minor', Cap: 'Capricornus', Car: 'Carina', Cas: 'Cassiopeia',
  Cen: 'Centaurus', Cep: 'Cepheus', Cet: 'Cetus', Cha: 'Chamaeleon', Cir: 'Circinus', Col: 'Columba',
  Com: 'Coma Berenices', CrA: 'Corona Australis', CrB: 'Corona Borealis', Crv: 'Corvus', Crt: 'Crater',
  Cru: 'Crux (the Southern Cross)', Cyg: 'Cygnus', Del: 'Delphinus', Dor: 'Dorado', Dra: 'Draco',
  Equ: 'Equuleus', Eri: 'Eridanus', For: 'Fornax', Gem: 'Gemini', Gru: 'Grus', Her: 'Hercules',
  Hor: 'Horologium', Hya: 'Hydra', Hyi: 'Hydrus', Ind: 'Indus', Lac: 'Lacerta', Leo: 'Leo',
  LMi: 'Leo Minor', Lep: 'Lepus', Lib: 'Libra', Lup: 'Lupus', Lyn: 'Lynx', Lyr: 'Lyra', Men: 'Mensa',
  Mic: 'Microscopium', Mon: 'Monoceros', Mus: 'Musca', Nor: 'Norma', Oct: 'Octans', Oph: 'Ophiuchus',
  Ori: 'Orion', Pav: 'Pavo', Peg: 'Pegasus', Per: 'Perseus', Phe: 'Phoenix', Pic: 'Pictor',
  Psc: 'Pisces', PsA: 'Piscis Austrinus', Pup: 'Puppis', Pyx: 'Pyxis', Ret: 'Reticulum', Sge: 'Sagitta',
  Sgr: 'Sagittarius', Sco: 'Scorpius', Scl: 'Sculptor', Sct: 'Scutum', Ser: 'Serpens', Sex: 'Sextans',
  Tau: 'Taurus', Tel: 'Telescopium', Tri: 'Triangulum', TrA: 'Triangulum Australe', Tuc: 'Tucana',
  UMa: 'Ursa Major', UMi: 'Ursa Minor', Vel: 'Vela', Vir: 'Virgo', Vol: 'Volans', Vul: 'Vulpecula',
};

/** What people call the figure, when that's better known than the constellation's name. */
export const FIGURE_NICKNAMES = {
  UMa: 'the Big Dipper (the Plough)', UMi: 'the Little Dipper', Sgr: 'the Teapot in Sagittarius',
  Cru: 'the Southern Cross', Cyg: 'the Northern Cross (Cygnus)', Peg: 'the Great Square of Pegasus',
  Cas: 'the W of Cassiopeia', Ori: 'Orion', Cen: 'the Pointers',
};

/**
 * Stick figures: each is a list of chains, each chain a list of stars joined
 * in order. A bare letter means "in this constellation".
 */
export const FIGURES = {
  UMa: [['Eta', 'Zet', 'Eps', 'Del', 'Alp', 'Bet', 'Gam', 'Del']],
  UMi: [['Alp', 'Del', 'Eps', 'Zet', 'Bet', 'Gam', 'Eta', 'Zet']],
  Cas: [['Eps', 'Del', 'Gam', 'Alp', 'Bet']],
  Cep: [['Zet', 'Alp', 'Bet', 'Gam', 'Iot', 'Zet']],
  Cyg: [['Alp', 'Gam', 'Eta', 'Bet'], ['Del', 'Gam', 'Eps', 'Zet']],
  Lyr: [['Alp', 'Zet', 'Bet', 'Gam', 'Del', 'Zet']],
  Aql: [['Bet', 'Alp', 'Gam'], ['Alp', 'Del', 'Lam'], ['Del', 'The']],
  Del: [['Bet', 'Alp', 'Gam', 'Del', 'Bet', 'Eps']],
  Ori: [['Kap', 'Zet', 'Eps', 'Del', 'Bet'], ['Zet', 'Alp', 'Lam', 'Gam', 'Del']],
  Tau: [['Zet', 'Alp', 'The', 'Gam'], ['Gam', 'Del', 'Eps', 'Bet']],
  Gem: [['Alp', 'Bet'], ['Alp', 'Eps', 'Mu'], ['Bet', 'Del', 'Gam']],
  CMa: [['Bet', 'Alp', 'Del', 'Eps'], ['Del', 'Eta']],
  CMi: [['Alp', 'Bet']],
  Aur: [['Alp', 'Bet', 'The', 'Bet Tau', 'Iot', 'Alp']],
  Leo: [['Eps', 'Mu', 'Zet', 'Gam', 'Eta', 'Alp'], ['Gam', 'Del', 'Bet', 'The', 'Alp'], ['Del', 'The']],
  Boo: [['Alp', 'Eps', 'Del', 'Bet', 'Gam', 'Rho', 'Alp']],
  CrB: [['The', 'Bet', 'Alp', 'Gam', 'Del', 'Eps', 'Iot']],
  Her: [['Eps', 'Zet', 'Eta', 'Pi', 'Eps'], ['Zet', 'Bet']],
  Vir: [['Alp', 'Gam', 'Eta', 'Bet'], ['Gam', 'Del', 'Eps'], ['Del', 'Zet', 'Alp']],
  Oph: [['Alp', 'Kap', 'Del', 'Eps', 'Zet', 'Eta', 'Bet', 'Alp']],
  Sco: [['Bet', 'Del', 'Pi'], ['Del', 'Sig', 'Alp', 'Tau', 'Eps', 'Mu', 'Zet', 'Eta', 'The', 'Iot', 'Kap', 'Lam']],
  Sgr: [['Gam', 'Eps', 'Del', 'Gam'], ['Del', 'Lam', 'Phi', 'Del'], ['Eps', 'Zet', 'Phi'], ['Phi', 'Sig', 'Tau', 'Zet']],
  Crv: [['Gam', 'Del', 'Bet', 'Eps', 'Gam'], ['Eps', 'Alp']],
  Cru: [['Alp', 'Gam'], ['Bet', 'Del']],
  Cen: [['Alp', 'Bet']],
  TrA: [['Alp', 'Bet', 'Gam', 'Alp']],
  Peg: [['Alp', 'Bet', 'Alp And', 'Gam', 'Alp'], ['Alp', 'Zet', 'The', 'Eps']],
  And: [['Alp', 'Del', 'Bet', 'Gam']],
  Per: [['Eta', 'Gam', 'Alp', 'Del', 'Eps', 'Zet'], ['Alp', 'Bet']],
  Tri: [['Alp', 'Bet', 'Gam', 'Alp']],
  Ari: [['Gam', 'Bet', 'Alp']],
  Dra: [['Bet', 'Gam', 'Xi', 'Nu', 'Bet'], ['Xi', 'Del', 'Zet', 'Eta', 'The', 'Iot', 'Alp', 'Kap', 'Lam']],
};

/** Traditional names of the brighter stars, by Bayer designation. */
export const STAR_NAMES = {
  'Alp CMa': 'Sirius', 'Alp Car': 'Canopus', 'Alp Cen': 'Alpha Centauri', 'Alp Boo': 'Arcturus',
  'Alp Lyr': 'Vega', 'Alp Aur': 'Capella', 'Bet Ori': 'Rigel', 'Alp CMi': 'Procyon', 'Alp Eri': 'Achernar',
  'Alp Ori': 'Betelgeuse', 'Bet Cen': 'Hadar', 'Alp Aql': 'Altair', 'Alp Cru': 'Acrux',
  'Alp Tau': 'Aldebaran', 'Alp Vir': 'Spica', 'Alp Sco': 'Antares', 'Bet Gem': 'Pollux',
  'Alp PsA': 'Fomalhaut', 'Alp Cyg': 'Deneb', 'Bet Cru': 'Mimosa', 'Alp Leo': 'Regulus',
  'Eps CMa': 'Adhara', 'Alp Gem': 'Castor', 'Gam Cru': 'Gacrux', 'Lam Sco': 'Shaula',
  'Gam Ori': 'Bellatrix', 'Bet Tau': 'Elnath', 'Bet Car': 'Miaplacidus', 'Eps Ori': 'Alnilam',
  'Alp Gru': 'Alnair', 'Zet Ori': 'Alnitak', 'Eps UMa': 'Alioth', 'Alp Per': 'Mirfak', 'Alp UMa': 'Dubhe',
  'Del CMa': 'Wezen', 'Eta UMa': 'Alkaid', 'Eps Sgr': 'Kaus Australis', 'The Sco': 'Sargas',
  'Bet Aur': 'Menkalinan', 'Alp TrA': 'Atria', 'Gam Gem': 'Alhena', 'Alp Pav': 'Peacock',
  'Bet CMa': 'Mirzam', 'Alp Hya': 'Alphard', 'Alp UMi': 'Polaris (the Pole Star)', 'Gam Leo': 'Algieba',
  'Alp Ari': 'Hamal', 'Bet UMi': 'Kochab', 'Sig Sgr': 'Nunki', 'Alp And': 'Alpheratz', 'Bet And': 'Mirach',
  'Kap Ori': 'Saiph', 'Bet Per': 'Algol', 'Alp Oph': 'Rasalhague', 'Zet UMa': 'Mizar', 'Bet Leo': 'Denebola',
  'Gam Cyg': 'Sadr', 'Alp Cas': 'Schedar', 'Bet Cas': 'Caph', 'Gam Dra': 'Eltanin', 'Alp Peg': 'Markab',
  'Bet Peg': 'Scheat', 'Gam Peg': 'Algenib', 'Eps Peg': 'Enif', 'Alp Cep': 'Alderamin', 'Bet UMa': 'Merak',
  'Gam UMa': 'Phecda', 'Del UMa': 'Megrez', 'Alp CrB': 'Alphecca', 'Del Ori': 'Mintaka',
  'Bet Lib': 'Zubeneschamali', 'Alp Lib': 'Zubenelgenubi', 'Alp Col': 'Phact', 'Eps Boo': 'Izar',
  'Alp Cet': 'Menkar', 'Bet Cet': 'Diphda', 'Omi Cet': 'Mira', 'Alp Ser': 'Unukalhai', 'Eta Tau': 'Alcyone (the Pleiades)',
  'Bet Lyr': 'Sheliak', 'Gam Lyr': 'Sulafat', 'Bet Cyg': 'Albireo', 'Gam And': 'Almach', 'Bet Dra': 'Rastaban',
  'Alp Her': 'Rasalgethi', 'Bet Her': 'Kornephoros', 'Del Sco': 'Dschubba', 'Bet Sco': 'Acrab',
  'Eps Sco': 'Larawag', 'Gam Vel': 'Regor', 'Eps Car': 'Avior', 'Del Vel': 'Alsephina', 'Lam Vel': 'Suhail',
  'Zet Pup': 'Naos', 'Alp Phe': 'Ankaa', 'Bet Gru': 'Tiaki', 'Alp Del': 'Sualocin', 'Bet Del': 'Rotanev',
  'Eta Boo': 'Muphrid', 'Gam Crv': 'Gienah', 'Del Crv': 'Algorab', 'Bet Crv': 'Kraz',
};

/** Short labels for drawing a figure on the small sky chart. */
export const FIGURE_LABELS = {
  UMa: 'Big Dipper', UMi: 'Little Dipper', Sgr: 'Teapot', Cru: 'Southern Cross', Peg: 'Great Square',
  Cen: 'Pointers', CrB: 'Corona Bor.', TrA: 'Triangulum Aus.',
};
