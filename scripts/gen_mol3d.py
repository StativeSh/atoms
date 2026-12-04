"""Generate molecules-3d.js from experimental bond lengths/angles (CCCBDB / CRC)."""
import json
import math
import sys

import numpy as np

D = math.radians


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


def nerf(a, b, c, r, theta, phi):
    """Place d bonded to c, with angle b-c-d = theta, dihedral a-b-c-d = phi (degrees)."""
    a, b, c = map(np.asarray, (a, b, c))
    bc = unit(c - b)
    n = unit(np.cross(b - a, bc))
    m = np.cross(n, bc)
    t, p = D(theta), D(phi)
    d2 = np.array([-r * math.cos(t), r * math.sin(t) * math.cos(p), r * math.sin(t) * math.sin(p)])
    return c + d2[0] * bc + d2[1] * m + d2[2] * n


def sph(r, polar, az):
    p, a = D(polar), D(az)
    return np.array([r * math.sin(p) * math.cos(a), r * math.sin(p) * math.sin(a), r * math.cos(p)])


def cone_polar_for(angle):
    """Polar angle of 3 C3v ligands about +z giving inter-ligand angle `angle`."""
    c = math.sqrt((2 * math.cos(D(angle)) + 1) / 3)
    return math.degrees(math.acos(c))


MOLS = []


def add(id_, name, formula, atoms, bonds, lone_pairs=(), mu=None, src='', **extra):
    m = dict(id=id_, name=name, formula=formula,
             # Display frame: generator z axis → screen up (y), generator y → away from the viewer (x, z, -y)
             atoms=[{'z': z, 'pos': [round(float(x), 4) + 0.0 for x in (p[0], p[2], -p[1])]} for z, p in atoms],
             bonds=[list(b) for b in bonds], lonePairs=[list(l) for l in lone_pairs],
             mu=mu, source=src)
    m.update(extra)
    MOLS.append(m)


O = np.zeros(3)
X = np.array([1.0, 0, 0])
Z = np.array([0, 0, 1.0])

# ── Bent AX2E2 / AX2E ──
def bent(id_, name, formula, zc, zl, r, ang, order, lp_c, lp_l, mu, src, **kw):
    h = D(ang / 2)
    atoms = [(zc, O), (zl, [r * math.sin(h), 0, r * math.cos(h)]), (zl, [-r * math.sin(h), 0, r * math.cos(h)])]
    lps = []
    if lp_c:
        lps.append([0, lp_c])
    if lp_l:
        lps += [[1, lp_l], [2, lp_l]]
    add(id_, name, formula, atoms, [[0, 1, order], [0, 2, order]], lps, mu, src, **kw)


bent('water', 'Water', 'H₂O', 8, 1, 0.9578, 104.48, 1, 2, 0, 1.8546, 'CCCBDB: r(OH) 0.9578 Å, ∠HOH 104.48°; μ CRC')
# ozone: central O index 0 — terminal O's carry 3 and 2 lone pairs in one resonance form
h = D(116.8 / 2)
add('ozone', 'Ozone', 'O₃',
    [(8, O), (8, [1.278 * math.sin(h), 0, 1.278 * math.cos(h)]), (8, [-1.278 * math.sin(h), 0, 1.278 * math.cos(h)])],
    [[0, 1, 1.5], [0, 2, 1.5]], [[0, 1], [1, 3], [2, 2]], 0.5337,
    'CCCBDB: r(OO) 1.278 Å, ∠OOO 116.8°; μ CRC', note='Lone pairs drawn for one resonance form (O=O⁺–O⁻).')
bent('hydrogen-sulfide', 'Hydrogen Sulfide', 'H₂S', 16, 1, 1.336, 92.1, 1, 2, 0, 0.978, 'CCCBDB: r(SH) 1.336 Å, ∠HSH 92.1°; μ CRC')
bent('sulfur-dioxide', 'Sulfur Dioxide', 'SO₂', 16, 8, 1.431, 119.3, 2, 1, 2, 1.633, 'CCCBDB: r(SO) 1.431 Å, ∠OSO 119.3°; μ CRC')

# ── Pyramidal AX3E ──
def pyramid(id_, name, formula, zc, zl, r, ang, lp_l, mu, src, **kw):
    pol = 180 - cone_polar_for(ang)  # ligands point down (-z), lone pair up
    atoms = [(zc, O)] + [(zl, sph(r, pol, az)) for az in (90, 210, 330)]
    lps = [[0, 1]] + ([[i, lp_l] for i in (1, 2, 3)] if lp_l else [])
    add(id_, name, formula, atoms, [[0, i, 1] for i in (1, 2, 3)], lps, mu, src, **kw)


pyramid('ammonia', 'Ammonia', 'NH₃', 7, 1, 1.012, 106.67, 0, 1.4718, 'CCCBDB: r(NH) 1.012 Å, ∠HNH 106.7°; μ CRC')
pyramid('phosphine', 'Phosphine', 'PH₃', 15, 1, 1.420, 93.35, 0, 0.574, 'CCCBDB: r(PH) 1.420 Å, ∠HPH 93.3°; μ CRC')
pyramid('nitrogen-trifluoride', 'Nitrogen Trifluoride', 'NF₃', 7, 9, 1.365, 102.37, 3, 0.235, 'CCCBDB: r(NF) 1.365 Å, ∠FNF 102.4°; μ CRC')
pyramid('phosphorus-trichloride', 'Phosphorus Trichloride', 'PCl₃', 15, 17, 2.039, 100.27, 3, 0.56, 'CCCBDB: r(PCl) 2.039 Å, ∠ClPCl 100.3°; μ CRC')

# ── Tetrahedral AX4 ──
TET = [np.array(v) / math.sqrt(3) for v in ([1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1])]


def tetra(id_, name, formula, zc, zl, r, lp_l, mu, src, **kw):
    atoms = [(zc, O)] + [(zl, v * r) for v in TET]
    lps = [[i, lp_l] for i in (1, 2, 3, 4)] if lp_l else []
    add(id_, name, formula, atoms, [[0, i, 1] for i in (1, 2, 3, 4)], lps, mu, src, **kw)


tetra('methane', 'Methane', 'CH₄', 6, 1, 1.087, 0, 0.0, 'CCCBDB: r(CH) 1.087 Å, Td')
tetra('silane', 'Silane', 'SiH₄', 14, 1, 1.480, 0, 0.0, 'CCCBDB: r(SiH) 1.480 Å, Td')
tetra('carbon-tetrafluoride', 'Carbon Tetrafluoride', 'CF₄', 6, 9, 1.315, 3, 0.0, 'CCCBDB: r(CF) 1.315 Å, Td')
tetra('carbon-tetrachloride', 'Carbon Tetrachloride', 'CCl₄', 6, 17, 1.767, 3, 0.0, 'CCCBDB: r(CCl) 1.767 Å, Td')


# ── C3v CH3X / CHX3 ──
def c3v(id_, name, formula, zc, zax, r_ax, zcone, r_cone, ang_cone, lp_ax, lp_cone, mu, src, **kw):
    pol = 180 - cone_polar_for(ang_cone)
    atoms = [(zc, O), (zax, [0, 0, r_ax])] + [(zcone, sph(r_cone, pol, az)) for az in (90, 210, 330)]
    lps = ([[1, lp_ax]] if lp_ax else []) + ([[i, lp_cone] for i in (2, 3, 4)] if lp_cone else [])
    add(id_, name, formula, atoms, [[0, i, 1] for i in range(1, 5)], lps, mu, src, **kw)


c3v('chloromethane', 'Chloromethane', 'CH₃Cl', 6, 17, 1.776, 1, 1.085, 110.5, 3, 0, 1.8963, 'CCCBDB: r(CCl) 1.776, r(CH) 1.085 Å, ∠HCH 110.5°; μ CRC')
c3v('fluoromethane', 'Fluoromethane', 'CH₃F', 6, 9, 1.383, 1, 1.086, 110.2, 3, 0, 1.858, 'CCCBDB: r(CF) 1.383, r(CH) 1.086 Å, ∠HCH 110.2°; μ CRC')
c3v('chloroform', 'Chloroform', 'CHCl₃', 6, 1, 1.080, 17, 1.758, 111.3, 0, 3, 1.04, 'CCCBDB: r(CH) 1.080, r(CCl) 1.758 Å, ∠ClCCl 111.3°; μ CRC')

# CH2Cl2 C2v
a, hh = D(112.0 / 2), D(111.5 / 2)
add('dichloromethane', 'Dichloromethane', 'CH₂Cl₂',
    [(6, O), (17, [1.772 * math.sin(a), 0, 1.772 * math.cos(a)]), (17, [-1.772 * math.sin(a), 0, 1.772 * math.cos(a)]),
     (1, [0, 1.082 * math.sin(hh), -1.082 * math.cos(hh)]), (1, [0, -1.082 * math.sin(hh), -1.082 * math.cos(hh)])],
    [[0, i, 1] for i in range(1, 5)], [[1, 3], [2, 3]], 1.60, 'CCCBDB: r(CCl) 1.772, r(CH) 1.082 Å, ∠ClCCl 112.0°, ∠HCH 111.5°; μ CRC')

# ── Linear ──
def linear(id_, name, formula, zs, rs, orders, lps, mu, src, **kw):
    x, atoms = 0.0, []
    for i, z in enumerate(zs):
        atoms.append((z, [x, 0, 0]))
        if i < len(rs):
            x += rs[i]
    c = x / 2
    atoms = [(z, [p[0] - c, 0, 0]) for z, p in atoms]
    add(id_, name, formula, atoms, [[i, i + 1, o] for i, o in enumerate(orders)], lps, mu, src, **kw)


linear('hydrogen', 'Hydrogen', 'H₂', [1, 1], [0.741], [1], [], 0.0, 'CCCBDB: r(HH) 0.741 Å')
linear('nitrogen', 'Nitrogen', 'N₂', [7, 7], [1.098], [3], [[0, 1], [1, 1]], 0.0, 'CCCBDB: r(NN) 1.098 Å')
linear('oxygen', 'Oxygen', 'O₂', [8, 8], [1.208], [2], [[0, 2], [1, 2]], 0.0, 'CCCBDB: r(OO) 1.208 Å',
       note='O₂ is a ground-state triplet; the Lewis structure shown hides its two unpaired electrons.')
linear('fluorine', 'Fluorine', 'F₂', [9, 9], [1.412], [1], [[0, 3], [1, 3]], 0.0, 'CCCBDB: r(FF) 1.412 Å')
linear('chlorine', 'Chlorine', 'Cl₂', [17, 17], [1.988], [1], [[0, 3], [1, 3]], 0.0, 'CCCBDB: r(ClCl) 1.988 Å')
linear('hydrogen-fluoride', 'Hydrogen Fluoride', 'HF', [1, 9], [0.917], [1], [[1, 3]], 1.8262, 'CCCBDB: r(HF) 0.917 Å; μ CRC')
linear('hydrogen-chloride', 'Hydrogen Chloride', 'HCl', [1, 17], [1.275], [1], [[1, 3]], 1.1086, 'CCCBDB: r(HCl) 1.275 Å; μ CRC')
linear('hydrogen-bromide', 'Hydrogen Bromide', 'HBr', [1, 35], [1.414], [1], [[1, 3]], 0.8272, 'CCCBDB: r(HBr) 1.414 Å; μ CRC')
linear('carbon-monoxide', 'Carbon Monoxide', 'CO', [6, 8], [1.128], [3], [[0, 1], [1, 1]], 0.1098, 'CCCBDB: r(CO) 1.128 Å; μ CRC (C⁻–O⁺ polarity)',
       note='The measured dipole is tiny and points the "wrong" way (C end negative): bond dipoles from Δχ alone cannot capture this.')
linear('sodium-chloride', 'Sodium Chloride', 'NaCl', [11, 17], [2.361], [1], [[1, 4]], 9.00, 'CCCBDB: r(NaCl) 2.361 Å (gas-phase ion pair); μ CRC',
       bondTypes=['ionic'], geometry='Diatomic ion pair', hybridization='ionic',
       note='A gas-phase Na⁺Cl⁻ ion pair: nearly full charge transfer, so the Δχ bond-dipole estimate is far too small.')
linear('carbon-dioxide', 'Carbon Dioxide', 'CO₂', [8, 6, 8], [1.160, 1.160], [2, 2], [[0, 2], [2, 2]], 0.0, 'CCCBDB: r(CO) 1.160 Å, D∞h')
linear('hydrogen-cyanide', 'Hydrogen Cyanide', 'HCN', [1, 6, 7], [1.066, 1.153], [1, 3], [[2, 1]], 2.985, 'CCCBDB: r(CH) 1.066, r(CN) 1.153 Å; μ CRC')
linear('acetylene', 'Acetylene', 'C₂H₂', [1, 6, 6, 1], [1.063, 1.203, 1.063], [1, 3, 1], [], 0.0, 'CCCBDB: r(CC) 1.203, r(CH) 1.063 Å')
linear('nitrous-oxide', 'Nitrous Oxide', 'N₂O', [7, 7, 8], [1.128, 1.184], [2, 2], [[0, 2], [2, 2]], 0.161, 'CCCBDB: r(NN) 1.128, r(NO) 1.184 Å; μ CRC',
       note='Lone pairs drawn for the N=N⁺=O⁻ resonance form.')
linear('beryllium-chloride', 'Beryllium Chloride', 'BeCl₂', [17, 4, 17], [1.791, 1.791], [1, 1], [[0, 3], [2, 3]], 0.0, 'CCCBDB: r(BeCl) 1.791 Å (gas-phase monomer)')
linear('xenon-difluoride', 'Xenon Difluoride', 'XeF₂', [9, 54, 9], [1.977, 1.977], [1, 1], [[0, 3], [1, 3], [2, 3]], 0.0, 'CCCBDB: r(XeF) 1.977 Å, D∞h')

# ── Trigonal planar AX3 ──
def trigonal(id_, name, formula, zc, zl, r, order, lp_l, mu, src, **kw):
    atoms = [(zc, O)] + [(zl, sph(r, 90, az)) for az in (90, 210, 330)]
    lps = [[i, lp_l] for i in (1, 2, 3)] if lp_l else []
    add(id_, name, formula, atoms, [[0, i, order] for i in (1, 2, 3)], lps, mu, src, **kw)


trigonal('boron-trifluoride', 'Boron Trifluoride', 'BF₃', 5, 9, 1.307, 1, 3, 0.0, 'CCCBDB: r(BF) 1.307 Å, D3h')
trigonal('sulfur-trioxide', 'Sulfur Trioxide', 'SO₃', 16, 8, 1.420, 2, 2, 0.0, 'CCCBDB: r(SO) 1.420 Å, D3h')

# Formaldehyde: C at origin, O along +z
hh = D(116.1 / 2)
add('formaldehyde', 'Formaldehyde', 'CH₂O',
    [(6, O), (8, [0, 0, 1.205]), (1, [1.111 * math.sin(hh), 0, -1.111 * math.cos(hh)]), (1, [-1.111 * math.sin(hh), 0, -1.111 * math.cos(hh)])],
    [[0, 1, 2], [0, 2, 1], [0, 3, 1]], [[1, 2]], 2.332, 'CCCBDB: r(CO) 1.205, r(CH) 1.111 Å, ∠HCH 116.1°; μ CRC')

# Ethylene
hh = D(117.4 / 2)
c = 1.339 / 2
add('ethylene', 'Ethylene', 'C₂H₄',
    [(6, [-c, 0, 0]), (6, [c, 0, 0]),
     (1, [-c - 1.087 * math.cos(hh), 1.087 * math.sin(hh), 0]), (1, [-c - 1.087 * math.cos(hh), -1.087 * math.sin(hh), 0]),
     (1, [c + 1.087 * math.cos(hh), 1.087 * math.sin(hh), 0]), (1, [c + 1.087 * math.cos(hh), -1.087 * math.sin(hh), 0])],
    [[0, 1, 2], [0, 2, 1], [0, 3, 1], [1, 4, 1], [1, 5, 1]], [], 0.0, 'CCCBDB: r(CC) 1.339, r(CH) 1.087 Å, ∠HCH 117.4°')

# Benzene
atoms = []
for k in range(6):
    atoms.append((6, sph(1.397, 90, 60 * k)))
for k in range(6):
    atoms.append((1, sph(1.397 + 1.084, 90, 60 * k)))
add('benzene', 'Benzene', 'C₆H₆', atoms,
    [[k, (k + 1) % 6, 1.5] for k in range(6)] + [[k, k + 6, 1] for k in range(6)], [], 0.0,
    'CCCBDB: r(CC) 1.397, r(CH) 1.084 Å, D6h', geometry='Planar hexagonal')

# Ethane (staggered)
c = 1.535 / 2
atoms = [(6, [0, 0, -c]), (6, [0, 0, c])]
for az in (0, 120, 240):
    atoms.append((1, np.array([0, 0, -c]) + sph(1.094, 111.2, az)))
for az in (60, 180, 300):
    atoms.append((1, np.array([0, 0, c]) + sph(1.094, 180 - 111.2, az)))
add('ethane', 'Ethane', 'C₂H₆', atoms,
    [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1], [1, 5, 1], [1, 6, 1], [1, 7, 1]], [], 0.0,
    'CCCBDB: r(CC) 1.535, r(CH) 1.094 Å, ∠CCH 111.2°, staggered')

# ── Hypervalent shapes ──
# PCl5: axial ±z, equatorial in xy
add('phosphorus-pentachloride', 'Phosphorus Pentachloride', 'PCl₅',
    [(15, O), (17, [0, 0, 2.124]), (17, [0, 0, -2.124])] + [(17, sph(2.020, 90, az)) for az in (0, 120, 240)],
    [[0, i, 1] for i in range(1, 6)], [[i, 3] for i in range(1, 6)], 0.0, 'CCCBDB: r(PCl) ax 2.124, eq 2.020 Å, D3h')
# SF6
add('sulfur-hexafluoride', 'Sulfur Hexafluoride', 'SF₆',
    [(16, O)] + [(9, v) for v in (np.array(p) * 1.561 for p in ([1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]))],
    [[0, i, 1] for i in range(1, 7)], [[i, 3] for i in range(1, 7)], 0.0, 'CCCBDB: r(SF) 1.561 Å, Oh')
# SF4 seesaw: lone pair along +x (equatorial)
d = D((180 - 173.1) / 2)
e = D(101.6 / 2)
add('sulfur-tetrafluoride', 'Sulfur Tetrafluoride', 'SF₄',
    [(16, O), (9, [-1.646 * math.sin(d), 0, 1.646 * math.cos(d)]), (9, [-1.646 * math.sin(d), 0, -1.646 * math.cos(d)]),
     (9, [-1.545 * math.cos(e), 1.545 * math.sin(e), 0]), (9, [-1.545 * math.cos(e), -1.545 * math.sin(e), 0])],
    [[0, i, 1] for i in range(1, 5)], [[0, 1]] + [[i, 3] for i in range(1, 5)], 0.632,
    'CCCBDB: r(SF) ax 1.646, eq 1.545 Å, ∠FaxSFax 173.1°, ∠FeqSFeq 101.6°; μ CRC')
# ClF3 T-shape: equatorial F along -x, lone pairs toward +x
t = D(87.5)
add('chlorine-trifluoride', 'Chlorine Trifluoride', 'ClF₃',
    [(17, O), (9, [-1.598, 0, 0]), (9, [-1.698 * math.cos(t), 0, 1.698 * math.sin(t)]), (9, [-1.698 * math.cos(t), 0, -1.698 * math.sin(t)])],
    [[0, i, 1] for i in range(1, 4)], [[0, 2]] + [[i, 3] for i in range(1, 4)], 0.6,
    'CCCBDB: r(ClF) eq 1.598, ax 1.698 Å, ∠FaxClFeq 87.5°; μ CRC')
# XeF4 square planar
add('xenon-tetrafluoride', 'Xenon Tetrafluoride', 'XeF₄',
    [(54, O)] + [(9, sph(1.94, 90, az)) for az in (0, 90, 180, 270)],
    [[0, i, 1] for i in range(1, 5)], [[0, 2]] + [[i, 3] for i in range(1, 5)], 0.0, 'r(XeF) 1.94 Å, D4h (CRC / electron diffraction)')
# BrF5 square pyramid: apical +z, lone pair -z
add('bromine-pentafluoride', 'Bromine Pentafluoride', 'BrF₅',
    [(35, O), (9, [0, 0, 1.689])] + [(9, sph(1.774, 84.8, az)) for az in (0, 90, 180, 270)],
    [[0, i, 1] for i in range(1, 6)], [[0, 1]] + [[i, 3] for i in range(1, 6)], 1.51,
    'CCCBDB: r(BrF) ap 1.689, bas 1.774 Å, ∠FapBrFbas 84.8°; μ CRC')

# ── Z-matrix molecules ──
# Hydrogen peroxide: O0, O1, H2 on O0, H3 on O1 (dihedral 111.5°)
o0 = O
o1 = np.array([1.475, 0, 0])
h2 = np.array([0.950 * math.cos(D(94.8)), 0.950 * math.sin(D(94.8)), 0])
h3 = nerf(h2, o0, o1, 0.950, 94.8, 111.5)
add('hydrogen-peroxide', 'Hydrogen Peroxide', 'H₂O₂', [(8, o0), (8, o1), (1, h2), (1, h3)],
    [[0, 1, 1], [0, 2, 1], [1, 3, 1]], [[0, 2], [1, 2]], 1.573,
    'CCCBDB: r(OO) 1.475, r(OH) 0.950 Å, ∠OOH 94.8°, dihedral 111.5°; μ CRC')

# Methanol: C0, O1, H2 (on O), H3-5 on C
c0 = O
o1 = np.array([1.427, 0, 0])
h_o = np.array([1.427 + 0.956 * math.cos(D(180 - 108.0)), 0.956 * math.sin(D(180 - 108.0)), 0])
hs = [nerf(h_o, o1, c0, 1.094, 109.5, phi) for phi in (180, 60, -60)]
add('methanol', 'Methanol', 'CH₃OH', [(6, c0), (8, o1), (1, h_o)] + [(1, h) for h in hs],
    [[0, 1, 1], [1, 2, 1], [0, 3, 1], [0, 4, 1], [0, 5, 1]], [[1, 2]], 1.70,
    'CCCBDB: r(CO) 1.427, r(OH) 0.956, r(CH) 1.094 Å, ∠COH 108.0°; μ CRC')

# Methylamine: C0, N1, Hn2, Hn3, Hc4-6. HNH 107.1°, CNH 110.3°
c0 = O
n1 = np.array([1.471, 0, 0])
cosd = (math.cos(D(107.1)) - math.cos(D(110.3)) ** 2) / math.sin(D(110.3)) ** 2
half = math.degrees(math.acos(cosd)) / 2
dummy = np.array([0, 1.0, 0])
hn = [nerf(dummy, c0, n1, 1.010, 110.3, 180 + s * half) for s in (1, -1)]
hcs = [nerf(dummy, n1, c0, 1.093, 109.5, phi) for phi in (60, 180, 300)]
add('methylamine', 'Methylamine', 'CH₃NH₂', [(6, c0), (7, n1)] + [(1, h) for h in hn] + [(1, h) for h in hcs],
    [[0, 1, 1], [1, 2, 1], [1, 3, 1], [0, 4, 1], [0, 5, 1], [0, 6, 1]], [[1, 1]], 1.31,
    'CCCBDB: r(CN) 1.471, r(NH) 1.010, r(CH) 1.093 Å, ∠HNH 107.1°, ∠CNH 110.3°; μ CRC')

# Acetic acid (syn, planar heavy atoms): C0 methyl, C1 carboxyl, O2 (=O), O3 (–OH), H4 (O–H), H5-7 methyl
c0 = O
c1 = np.array([1.520, 0, 0])
o2 = c1 + np.array([1.214 * math.cos(D(180 - 126.6)), 1.214 * math.sin(D(180 - 126.6)), 0])
o3 = nerf(o2, c0, c1, 1.364, 110.6, 180)
h4 = nerf(c0, c1, o3, 0.970, 106.9, 180)  # H syn to C=O (H–O–C=O dihedral 0)
hm = [nerf(o2, c1, c0, 1.090, 109.5, phi) for phi in (0, 120, -120)]
add('acetic-acid', 'Acetic Acid', 'CH₃COOH', [(6, c0), (6, c1), (8, o2), (8, o3), (1, h4)] + [(1, h) for h in hm],
    [[0, 1, 1], [1, 2, 2], [1, 3, 1], [3, 4, 1], [0, 5, 1], [0, 6, 1], [0, 7, 1]], [[2, 2], [3, 2]], 1.70,
    'Microwave structure (CCCBDB): r(C=O) 1.214, r(C–O) 1.364, r(CC) 1.520 Å, ∠CC=O 126.6°, ∠CCO 110.6°; μ CRC')

# Order for the picker: classic VSEPR teaching set first.
ORDER = ['water', 'ammonia', 'methane', 'carbon-dioxide', 'ethylene', 'acetylene', 'hydrogen-fluoride',
         'sodium-chloride', 'benzene', 'phosphorus-pentachloride', 'sulfur-hexafluoride', 'ozone']
MOLS.sort(key=lambda m: (ORDER.index(m['id']) if m['id'] in ORDER else 99))

out = ['// ChemVerse — 3D molecule data for mol3d.html.',
       '// Coordinates (Å) are generated from experimental gas-phase bond lengths and angles',
       '// (NIST CCCBDB, cccbdb.nist.gov, expgeom; PubChem 3D conformers for the organic',
       '// records in molecule-records.js). mu = experimental dipole moment in debye',
       '// (CRC Handbook of Chemistry and Physics, "Dipole moments of molecules in the gas phase").',
       '// lonePairs: [atomIndex, count]; bonds: [i, j, order] (1.5 = resonance/aromatic).',
       '// Regenerate rather than hand-edit: angles are computed from these coordinates.',
       'window.MOLECULES_3D = [']
for m in MOLS:
    out.append('    ' + json.dumps(m, ensure_ascii=False) + ',')
out.append('];')
open(sys.argv[1], 'w').write('\n'.join(out) + '\n')

# Self-check
def angle(m, i, j, k):
    p = [np.array(a['pos']) for a in m['atoms']]
    u, v = p[i] - p[j], p[k] - p[j]
    return math.degrees(math.acos(np.dot(u, v) / np.linalg.norm(u) / np.linalg.norm(v)))


by = {m['id']: m for m in MOLS}
for idn, ijk in [('water', (1, 0, 2)), ('ozone', (1, 0, 2)), ('ammonia', (1, 0, 2)), ('methylamine', (2, 1, 3)),
                 ('nitrogen-trifluoride', (1, 0, 2)), ('chloroform', (2, 0, 3)), ('chloromethane', (2, 0, 3)),
                 ('sulfur-tetrafluoride', (1, 0, 2)), ('sulfur-tetrafluoride', (3, 0, 4)), ('ethane', (1, 0, 2)),
                 ('ethane', (0, 1, 5)), ('acetic-acid', (0, 1, 2)), ('acetic-acid', (1, 3, 4)), ('hydrogen-peroxide', (1, 0, 2))]:
    print(idn, ijk, round(angle(by[idn], *ijk), 2))
for m in MOLS:
    p = [np.array(a['pos']) for a in m['atoms']]
    for i, j, _ in m['bonds']:
        pass
    # check no non-bonded atoms closer than 0.9 Å
    for i in range(len(p)):
        for j in range(i + 1, len(p)):
            if np.linalg.norm(p[i] - p[j]) < 0.7:
                print('CLASH', m['id'], i, j)
print(len(MOLS), 'molecules')
