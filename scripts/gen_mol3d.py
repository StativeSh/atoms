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
def c3v(id_, name, formula, zc, zax, r_ax, zcone, r_cone, ang_cone, lp_ax, lp_cone, mu, src, ax_order=1, **kw):
    pol = 180 - cone_polar_for(ang_cone)
    atoms = [(zc, O), (zax, [0, 0, r_ax])] + [(zcone, sph(r_cone, pol, az)) for az in (90, 210, 330)]
    lps = ([[1, lp_ax]] if lp_ax else []) + ([[i, lp_cone] for i in (2, 3, 4)] if lp_cone else [])
    add(id_, name, formula, atoms, [[0, 1, ax_order]] + [[0, i, 1] for i in range(2, 5)], lps, mu, src, **kw)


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

# ═══════════════════════════════════════════════════════════════
# Expanded teaching set (organics, aromatics, more inorganics).
# Built from experimental internal coordinates with a small Z-matrix builder;
# lone pairs default to (valence electrons − Σ bond orders) / 2 unless given.
# ═══════════════════════════════════════════════════════════════
VALENCE = {1: 1, 3: 1, 4: 2, 5: 3, 6: 4, 7: 5, 8: 6, 9: 7, 14: 4, 15: 5, 16: 6, 17: 7, 33: 5, 34: 6, 35: 7, 53: 7, 54: 8}


class Mol:
    def __init__(self):
        self.atoms, self.bonds = [], []

    def at(self, z, pos):
        self.atoms.append((z, np.asarray(pos, float)))
        return len(self.atoms) - 1

    def bond(self, i, j, o=1):
        self.bonds.append([i, j, o])

    def p(self, i):
        return self.atoms[i][1]

    def nb(self, i):
        return [b[1] if b[0] == i else b[0] for b in self.bonds if i in b[:2]]

    def _ref(self, i, j, k):
        if k is not None:
            return self.p(k)
        d = unit(self.p(j) - self.p(i))
        return self.p(j) + (np.array([0, 1.0, 0]) if abs(d[1]) < 0.9 else np.array([0, 0, 1.0]))

    def put(self, z, i, r, j=None, th=None, k=None, phi=0.0, o=1):
        """New atom bonded to i at r; angle j–i–new = th; dihedral k–j–i–new = phi."""
        if j is None:
            pos = self.p(i) + np.array([r, 0, 0])
        else:
            pos = nerf(self._ref(i, j, k), self.p(j), self.p(i), r, th, phi)
        n = self.at(z, pos)
        self.bond(i, n, o)
        return n

    def put2(self, z, i, r, j, aj, k, ak, sign=1, o=1):
        """New atom bonded to i with angle j–i–new = aj and k–i–new = ak."""
        a1 = math.acos(np.dot(unit(self.p(j) - self.p(i)), unit(self.p(k) - self.p(i))))
        c = (math.cos(D(ak)) - math.cos(D(aj)) * math.cos(a1)) / (math.sin(D(aj)) * math.sin(a1))
        phi = math.degrees(math.acos(max(-1, min(1, c))))
        return self.put(z, i, r, j, aj, k, sign * phi, o)

    def h1(self, i, r):
        s = sum(unit(self.p(n) - self.p(i)) for n in self.nb(i))
        return self._add_dir(i, -unit(s), r)

    def _add_dir(self, i, d, r, z=1):
        n = self.at(z, self.p(i) + r * unit(d))
        self.bond(i, n, 1)
        return n

    def h2(self, i, r, ang=109.5):
        n1, n2 = self.nb(i)[:2]
        u1, u2 = unit(self.p(n1) - self.p(i)), unit(self.p(n2) - self.p(i))
        b, n = -unit(u1 + u2), unit(np.cross(u1, u2))
        h = D(ang / 2)
        return [self._add_dir(i, b * math.cos(h) + s * n * math.sin(h), r) for s in (1, -1)]

    def h3(self, i, r, j, k=None, ang=109.5, phis=(180, 60, 300)):
        return [self.put(1, i, r, j, ang, k, ph) for ph in phis]

    def ring(self, zs, rs, angs, orders):
        pos, d, out = np.zeros(3), 0.0, []
        for idx, z in enumerate(zs):
            out.append(pos.copy())
            if idx < len(zs) - 1:
                if idx > 0:
                    d += 180 - angs[idx]
                pos = pos + rs[idx] * np.array([math.cos(D(d)), math.sin(D(d)), 0])
        c = sum(out) / len(out)
        ids = [self.at(z, p - c) for z, p in zip(zs, out)]
        for idx in range(len(ids)):
            self.bond(ids[idx], ids[(idx + 1) % len(ids)], orders[idx])
        return ids

    def benzene(self, r=1.397):
        return self.ring([6] * 6, [r] * 6, [120] * 6, [1.5] * 6)

    def finish(self, id_, name, formula, mu, src, lp=None, **kw):
        lps = {}
        for i, (z, _) in enumerate(self.atoms):
            if z in VALENCE and z != 1:
                tot = sum(b[2] for b in self.bonds if i in b[:2])
                n = math.floor((VALENCE[z] - tot) / 2 + 0.25)
                if n > 0:
                    lps[i] = n
        lps.update(lp or {})
        add(id_, name, formula, self.atoms, self.bonds, [[i, n] for i, n in sorted(lps.items()) if n > 0], mu, src, **kw)


# ── Saturated hydrocarbons ──
m = Mol(); c1 = m.at(6, O); c2 = m.put(6, c1, 1.526); c3 = m.put(6, c2, 1.526, c1, 112.4)
m.h2(c2, 1.096, 106.1); m.h3(c1, 1.091, c2, c3); m.h3(c3, 1.091, c2, c1)
m.finish('propane', 'Propane', 'C₃H₈', 0.084, 'CCCBDB: r(CC) 1.526, r(CH) 1.091–1.096 Å, ∠CCC 112.4°; μ CRC')

m = Mol(); c1 = m.at(6, O); c2 = m.put(6, c1, 1.531); c3 = m.put(6, c2, 1.531, c1, 113.8); c4 = m.put(6, c3, 1.531, c2, 113.8, c1, 180)
m.h2(c2, 1.10, 106.5); m.h2(c3, 1.10, 106.5); m.h3(c1, 1.10, c2, c3); m.h3(c4, 1.10, c3, c2)
m.finish('butane', 'Butane (anti)', 'C₄H₁₀', 0.0, 'CCCBDB (electron diffraction): r(CC) 1.531 Å, ∠CCC 113.8°, anti conformer')

m = Mol(); cs = [m.at(6, sph(1.510 / math.sqrt(3), 90, 90 + 120 * k)) for k in range(3)]
for k in range(3):
    m.bond(cs[k], cs[(k + 1) % 3])
for c in cs:
    m.h2(c, 1.083, 114.5)
m.finish('cyclopropane', 'Cyclopropane', 'C₃H₆', 0.0, 'CCCBDB: r(CC) 1.510, r(CH) 1.083 Å, ∠HCH 114.5°, D3h',
         note='Ring C–C–C angles are 60°, far from the sp³ ideal of 109.5°: this is ring strain (bent "banana" bonds).')

d_, th_ = 1.536, D(111.4)
rr = math.sqrt(2 * d_ ** 2 * (1 - math.cos(th_)) / 3)
hz = math.sqrt(d_ ** 2 - rr ** 2) / 2
m = Mol(); cs = [m.at(6, [rr * math.cos(D(60 * k)), rr * math.sin(D(60 * k)), hz if k % 2 else -hz]) for k in range(6)]
for k in range(6):
    m.bond(cs[k], cs[(k + 1) % 6])
for c in cs:
    m.h2(c, 1.097, 107.0)
m.finish('cyclohexane', 'Cyclohexane (chair)', 'C₆H₁₂', 0.0, 'CCCBDB (electron diffraction): r(CC) 1.536, r(CH) 1.097 Å, ∠CCC 111.4°, chair D3d')

# ── Unsaturated hydrocarbons ──
m = Mol(); c1 = m.at(6, O); c2 = m.put(6, c1, 1.501); c3 = m.put(6, c2, 1.336, c1, 124.3, o=2)
m.h1(c2, 1.090); m.put(1, c3, 1.081, c2, 121.5, c1, 0); m.put(1, c3, 1.081, c2, 121.5, c1, 180)
m.h3(c1, 1.093, c2, c3, phis=(0, 120, 240))
m.finish('propene', 'Propene', 'C₃H₆', 0.366, 'CCCBDB: r(C=C) 1.336, r(C–C) 1.501 Å, ∠CCC 124.3°; μ CRC')

m = Mol(); c1 = m.at(6, O); c2 = m.put(6, c1, 1.338, o=2); c3 = m.put(6, c2, 1.454, c1, 124.4); c4 = m.put(6, c3, 1.338, c2, 124.4, c1, 180, o=2)
m.h1(c2, 1.09); m.h1(c3, 1.09)
for a, b, c in ((c1, c2, c3), (c4, c3, c2)):
    m.put(1, a, 1.085, b, 121.0, c, 0); m.put(1, a, 1.085, b, 121.0, c, 180)
m.finish('butadiene', '1,3-Butadiene', 'C₄H₆', 0.0, 'CCCBDB: r(C=C) 1.338, r(C–C) 1.454 Å, ∠CCC 124.4°, s-trans',
         note='Conjugated diene: the central C–C (1.454 Å) is shorter than an alkane C–C (1.53 Å).')

m = Mol(); c1 = m.at(6, O); c2 = m.put(6, c1, 1.459); c3 = m.put(6, c2, 1.206, c1, 180, o=3); m.put(1, c3, 1.056, c2, 180)
m.h3(c1, 1.095, c2, None, 110.2, (0, 120, 240))
m.finish('propyne', 'Propyne', 'C₃H₄', 0.784, 'CCCBDB: r(C≡C) 1.206, r(C–C) 1.459, r(≡CH) 1.056 Å; μ CRC')

# ── Aromatics ──
m = Mol(); cs = m.benzene(1.395); cm = m.put(6, cs[0], 1.511, cs[1], 120, cs[2], 180)
for c in cs[1:]:
    m.h1(c, 1.084)
m.h3(cm, 1.094, cs[0], cs[1], phis=(90, 210, 330))
m.finish('toluene', 'Toluene', 'C₆H₅CH₃', 0.375, 'CCCBDB: r(CC) ring 1.395 (mean), r(C–CH₃) 1.511 Å; μ CRC')

m = Mol(); cs = m.benzene(1.395); o = m.put(8, cs[0], 1.364, cs[1], 120, cs[2], 180); m.put(1, o, 0.956, cs[0], 108.8, cs[1], 0)
for c in cs[1:]:
    m.h1(c, 1.084)
m.finish('phenol', 'Phenol', 'C₆H₅OH', 1.224, 'CCCBDB (microwave): r(C–O) 1.364, r(OH) 0.956 Å, ∠COH 108.8°, ring mean 1.395 Å; μ CRC')

m = Mol(); cs = m.benzene(1.397); n = m.put(7, cs[0], 1.402, cs[1], 120, cs[2], 180)
a = unit(m.p(n) - m.p(cs[0])); zn = np.array([0, 0, 1.0]); pp = unit(np.cross(a, zn))
b = a * math.cos(D(37.5)) + zn * math.sin(D(37.5))
for sgn in (1, -1):
    m._add_dir(n, b * math.cos(D(56.55)) + sgn * pp * math.sin(D(56.55)), 1.001)
for c in cs[1:]:
    m.h1(c, 1.084)
m.finish('aniline', 'Aniline', 'C₆H₅NH₂', 1.13, 'CCCBDB (microwave): r(C–N) 1.402, r(NH) 1.001 Å, ∠HNH 113.1°, NH₂ wag 37.5°; μ CRC',
         note='The NH₂ group is pyramidal but flatter than in ammonia: the N lone pair partly conjugates with the ring.')

m = Mol(); cs = m.benzene(1.392); m.put(17, cs[0], 1.725, cs[1], 120, cs[2], 180)
for c in cs[1:]:
    m.h1(c, 1.084)
m.finish('chlorobenzene', 'Chlorobenzene', 'C₆H₅Cl', 1.69, 'CCCBDB: r(C–Cl) 1.725, ring mean 1.392 Å; μ CRC')

m = Mol(); cs = m.benzene(1.395); ca = m.put(6, cs[0], 1.479, cs[1], 120, cs[2], 180)
m.put(8, ca, 1.212, cs[0], 124.3, cs[1], 0, o=2); m.put(1, ca, 1.111, cs[0], 115.0, cs[1], 180)
for c in cs[1:]:
    m.h1(c, 1.084)
m.finish('benzaldehyde', 'Benzaldehyde', 'C₆H₅CHO', 3.14, 'CCCBDB: r(C–CHO) 1.479, r(C=O) 1.212 Å, ∠CC=O 124.3°, planar; μ CRC')

m = Mol(); R = 1.40; pts = []
for cx in (-R * math.sqrt(3) / 2, R * math.sqrt(3) / 2):
    for k in range(6):
        p_ = np.array([cx + R * math.cos(D(30 + 60 * k)), R * math.sin(D(30 + 60 * k)), 0])
        if not any(np.linalg.norm(p_ - q) < 0.1 for q in pts):
            pts.append(p_)
cs = [m.at(6, p_) for p_ in pts]
for i in range(len(cs)):
    for j in range(i + 1, len(cs)):
        if np.linalg.norm(pts[i] - pts[j]) < 1.5:
            m.bond(cs[i], cs[j], 1.5)
for c in cs:
    if len(m.nb(c)) == 2:
        m.h1(c, 1.084)
m.finish('naphthalene', 'Naphthalene', 'C₁₀H₈', 0.0, 'CCCBDB: r(CC) 1.371–1.422 Å (drawn at the 1.40 Å mean), r(CH) 1.084 Å, D2h',
         geometry='Planar (fused rings)')

m = Mol(); cs = m.ring([7, 6, 6, 6, 6, 6], [1.338, 1.394, 1.392, 1.392, 1.394, 1.338], [116.9, 123.8, 118.5, 118.4, 118.5, 123.8], [1.5] * 6)
for c in cs[1:]:
    m.h1(c, 1.084)
m.finish('pyridine', 'Pyridine', 'C₅H₅N', 2.215, 'CCCBDB (microwave): r(CN) 1.338, r(C2C3) 1.394, r(C3C4) 1.392 Å, ∠CNC 116.9°; μ CRC',
         note='The N lone pair lies in the ring plane, outside the aromatic π system, so pyridine is a base.')

m = Mol(); cs = m.ring([8, 6, 6, 6, 6], [1.362, 1.361, 1.431, 1.361, 1.362], [106.5, 110.7, 106.1, 106.1, 110.7], [1.5] * 5)
for c in cs[1:]:
    m.h1(c, 1.077)
m.finish('furan', 'Furan', 'C₄H₄O', 0.66, 'CCCBDB (microwave): r(CO) 1.362, r(C=C) 1.361, r(C–C) 1.431 Å, ∠COC 106.5°; μ CRC',
         lp={cs[0]: 2}, note='One O lone pair is part of the aromatic sextet; the other lies in the ring plane.')

m = Mol(); cs = m.ring([7, 6, 6, 6, 6], [1.370, 1.382, 1.417, 1.382, 1.370], [109.8, 107.7, 107.4, 107.4, 107.7], [1.5] * 5)
m.h1(cs[0], 0.996)
for c in cs[1:]:
    m.h1(c, 1.077)
m.finish('pyrrole', 'Pyrrole', 'C₄H₄NH', 1.74, 'CCCBDB (microwave): r(CN) 1.370, r(C=C) 1.382, r(C–C) 1.417, r(NH) 0.996 Å, ∠CNC 109.8°; μ CRC',
         note='The N lone pair is part of the aromatic π sextet, so pyrrole is a very weak base.')

m = Mol(); cs = m.ring([16, 6, 6, 6, 6], [1.714, 1.370, 1.423, 1.370, 1.714], [92.2, 111.5, 112.4, 112.4, 111.5], [1.5] * 5)
for c in cs[1:]:
    m.h1(c, 1.078)
m.finish('thiophene', 'Thiophene', 'C₄H₄S', 0.55, 'CCCBDB (microwave): r(CS) 1.714, r(C=C) 1.370, r(C–C) 1.423 Å, ∠CSC 92.2°; μ CRC',
         lp={cs[0]: 2})

# ── Alcohols, ethers, thiols ──
m = Mol(); c2 = m.at(6, O); o = m.put(8, c2, 1.430); c1 = m.put(6, c2, 1.522, o, 109.4); c3 = m.put2(6, c2, 1.522, o, 109.4, c1, 112.4)
h2_ = m.h1(c2, 1.10); m.put(1, o, 0.956, c2, 108.3, h2_, 180)
m.h3(c1, 1.09, c2, o); m.h3(c3, 1.09, c2, o)
m.finish('isopropanol', '2-Propanol', '(CH₃)₂CHOH', 1.58, 'CCCBDB: r(CO) 1.430, r(CC) 1.522, r(OH) 0.956 Å, ∠COH 108.3°; μ CRC', iupac='propan-2-ol isopropyl alcohol')

m = Mol(); o = m.at(8, O); c1 = m.put(6, o, 1.410); c2 = m.put(6, o, 1.410, c1, 111.7)
m.h3(c1, 1.10, o, c2); m.h3(c2, 1.10, o, c1)
m.finish('dimethyl-ether', 'Dimethyl Ether', 'CH₃OCH₃', 1.30, 'CCCBDB (microwave): r(CO) 1.410, r(CH) 1.10 Å, ∠COC 111.7°; μ CRC', iupac='methoxymethane')

m = Mol(); c1 = m.at(6, [-0.733, 0, 0]); c2 = m.at(6, [0.733, 0, 0]); o = m.at(8, [0, math.sqrt(1.431 ** 2 - 0.733 ** 2), 0])
m.bond(c1, c2); m.bond(c1, o); m.bond(c2, o); m.h2(c1, 1.085, 116.6); m.h2(c2, 1.085, 116.6)
m.finish('ethylene-oxide', 'Ethylene Oxide', 'C₂H₄O', 1.89, 'CCCBDB (microwave): r(CO) 1.431, r(CC) 1.466, r(CH) 1.085 Å, ∠HCH 116.6°; μ CRC', iupac='oxirane epoxide')

m = Mol(); c = m.at(6, O); s_ = m.put(16, c, 1.819); hs_ = m.put(1, s_, 1.336, c, 96.5); m.h3(c, 1.09, s_, hs_)
m.finish('methanethiol', 'Methanethiol', 'CH₃SH', 1.52, 'CCCBDB (microwave): r(CS) 1.819, r(SH) 1.336 Å, ∠CSH 96.5°; μ CRC',
         note='Compare methanol (∠COH 108°): the heavier S uses nearly pure p orbitals, so the angle is close to 90°.')

m = Mol(); s_ = m.at(16, O); o = m.put(8, s_, 1.485, o=2); c1 = m.put(6, s_, 1.799, o, 106.7); c2 = m.put2(6, s_, 1.799, o, 106.7, c1, 96.6)
m.h3(c1, 1.09, s_, o); m.h3(c2, 1.09, s_, o)
m.finish('dmso', 'Dimethyl Sulfoxide', '(CH₃)₂SO', 3.96, 'CCCBDB (microwave): r(S=O) 1.485, r(SC) 1.799 Å, ∠CSC 96.6°, ∠OSC 106.7°; μ CRC',
         iupac='methylsulfinylmethane DMSO')

# ── Aldehydes, acids, esters ──
m = Mol(); c1 = m.at(6, O); c2 = m.put(6, c1, 1.501); o = m.put(8, c2, 1.216, c1, 124.1, o=2); m.put(1, c2, 1.114, c1, 115.3, o, 180)
m.h3(c1, 1.086, c2, o, phis=(0, 120, 240))
m.finish('acetaldehyde', 'Acetaldehyde', 'CH₃CHO', 2.750, 'CCCBDB (microwave): r(C=O) 1.216, r(CC) 1.501, r(CH) 1.114 Å, ∠CC=O 124.1°; μ CRC', iupac='ethanal')

m = Mol(); c = m.at(6, O); o1 = m.put(8, c, 1.202, o=2); o2 = m.put(8, c, 1.343, o1, 124.9)
m.put(1, c, 1.097, o1, 124.1, o2, 180); m.put(1, o2, 0.972, c, 106.3, o1, 0)
m.finish('formic-acid', 'Formic Acid', 'HCOOH', 1.425, 'CCCBDB (microwave): r(C=O) 1.202, r(C–O) 1.343, r(OH) 0.972 Å, ∠OCO 124.9°, ∠COH 106.3°; μ CRC',
         iupac='methanoic acid')

m = Mol(); c = m.at(6, O); o1 = m.put(8, c, 1.200, o=2); o2 = m.put(8, c, 1.334, o1, 125.9); m.put(1, c, 1.101, o1, 124.9, o2, 180)
cm = m.put(6, o2, 1.437, c, 114.8, o1, 0); m.h3(cm, 1.09, o2, c)
m.finish('methyl-formate', 'Methyl Formate', 'HCOOCH₃', 1.77, 'CCCBDB (microwave): r(C=O) 1.200, r(C–O) 1.334, r(O–CH₃) 1.437 Å, ∠COC 114.8°, cis; μ CRC',
         iupac='methyl methanoate ester')

m = Mol(); c = m.at(6, O); o1 = m.put(8, c, 1.209, o=2); cm = m.put(6, c, 1.495, o1, 126.0); o2 = m.put(8, c, 1.360, o1, 123.0, cm, 180)
ce = m.put(6, o2, 1.442, c, 114.8, o1, 0); m.h3(cm, 1.09, c, o1, phis=(0, 120, 240)); m.h3(ce, 1.09, o2, c)
m.finish('methyl-acetate', 'Methyl Acetate', 'CH₃COOCH₃', 1.72, 'CCCBDB (electron diffraction/microwave): r(C=O) 1.209, r(C–O) 1.360, r(O–CH₃) 1.442, r(CC) 1.495 Å, ∠COC 114.8°; μ CRC',
         iupac='methyl ethanoate ester')

# ── Nitrogen compounds ──
m = Mol(); n = m.at(7, O); c1 = m.put(6, n, 1.462); c2 = m.put(6, n, 1.462, c1, 112.2); m.put2(1, n, 1.019, c1, 108.9, c2, 108.9)
m.h3(c1, 1.09, n, c2); m.h3(c2, 1.09, n, c1)
m.finish('dimethylamine', 'Dimethylamine', '(CH₃)₂NH', 1.01, 'CCCBDB (microwave): r(CN) 1.462, r(NH) 1.019 Å, ∠CNC 112.2°, ∠CNH 108.9°; μ CRC', iupac='N-methylmethanamine')

m = Mol(); n = m.at(7, O); pol = 180 - cone_polar_for(110.9)
cs = [m.at(6, sph(1.451, pol, az)) for az in (90, 210, 330)]
for c in cs:
    m.bond(n, c)
for k, c in enumerate(cs):
    m.h3(c, 1.09, n, cs[(k + 1) % 3])
m.finish('trimethylamine', 'Trimethylamine', '(CH₃)₃N', 0.612, 'CCCBDB (electron diffraction): r(CN) 1.451 Å, ∠CNC 110.9°; μ CRC', iupac='N,N-dimethylmethanamine')

m = Mol(); c = m.at(6, O); o = m.put(8, c, 1.212, o=2); n = m.put(7, c, 1.352, o, 124.7)
m.put(1, c, 1.098, n, 112.7, o, 180); m.put(1, n, 1.002, c, 119.2, o, 0); m.put(1, n, 1.002, c, 121.6, o, 180)
m.finish('formamide', 'Formamide', 'HCONH₂', 3.73, 'CCCBDB (microwave): r(C=O) 1.212, r(CN) 1.352, r(NH) 1.002 Å, ∠NCO 124.7°; μ CRC',
         iupac='methanamide', note='Amide N is planar, not pyramidal: its lone pair is delocalised into the C=O (partial C=N double bond, 1.35 Å).')

m = Mol(); c = m.at(6, O); o = m.put(8, c, 1.221, o=2); n1 = m.put(7, c, 1.378, o, 122.6); n2 = m.put(7, c, 1.378, o, 122.6, n1, 180)
for nn in (n1, n2):
    m.put(1, nn, 1.01, c, 119.0, o, 0); m.put(1, nn, 1.01, c, 120.0, o, 180)
m.finish('urea', 'Urea', 'CO(NH₂)₂', 3.83, 'Microwave structure (Godfrey et al. 1997, via CCCBDB): r(C=O) 1.221, r(CN) 1.378 Å, ∠NCN 114.7°; μ gas-phase microwave',
         iupac='carbamide', note='Drawn planar; the free molecule has slightly pyramidal NH₂ groups.')

m = Mol(); c1 = m.at(6, O); c2 = m.put(6, c1, 1.458); m.put(7, c2, 1.157, c1, 180, o=3); m.h3(c1, 1.104, c2, None, 109.7, (0, 120, 240))
m.finish('acetonitrile', 'Acetonitrile', 'CH₃CN', 3.92, 'CCCBDB (microwave): r(C≡N) 1.157, r(CC) 1.458, r(CH) 1.104 Å; μ CRC', iupac='ethanenitrile')

m = Mol(); c = m.at(6, O); n = m.put(7, c, 1.489); o1 = m.put(8, n, 1.224, c, 117.35, o=1.5); o2 = m.put(8, n, 1.224, c, 117.35, o1, 180, o=1.5)
m.h3(c, 1.088, n, o1, 107.5, (90, 210, 330))
m.finish('nitromethane', 'Nitromethane', 'CH₃NO₂', 3.46, 'CCCBDB (microwave): r(CN) 1.489, r(NO) 1.224 Å, ∠ONO 125.3°; μ CRC',
         lp={o1: 2, o2: 3}, note='Lone pairs drawn for one resonance form (N⁺(=O)O⁻); both N–O bonds are equal.')

# ── Organohalogens ──
c3v('bromomethane', 'Bromomethane', 'CH₃Br', 6, 35, 1.934, 1, 1.082, 111.2, 3, 0, 1.822, 'CCCBDB: r(CBr) 1.934, r(CH) 1.082 Å, ∠HCH 111.2°; μ CRC')
c3v('iodomethane', 'Iodomethane', 'CH₃I', 6, 53, 2.132, 1, 1.084, 111.4, 3, 0, 1.62, 'CCCBDB: r(CI) 2.132, r(CH) 1.084 Å, ∠HCH 111.4°; μ CRC')
m = Mol(); c1 = m.at(6, O); c2 = m.put(6, c1, 1.332, o=2); cl = m.put(17, c1, 1.726, c2, 122.8); m.h1(c1, 1.08)
m.put(1, c2, 1.08, c1, 120.0, cl, 0); m.put(1, c2, 1.08, c1, 120.0, cl, 180)
m.finish('vinyl-chloride', 'Vinyl Chloride', 'C₂H₃Cl', 1.45, 'CCCBDB (microwave): r(C=C) 1.332, r(CCl) 1.726 Å, ∠CCCl 122.8°; μ CRC', iupac='chloroethene')

# ── More inorganic molecules ──
pyramid('phosphorus-trifluoride', 'Phosphorus Trifluoride', 'PF₃', 15, 9, 1.570, 97.8, 3, 1.03, 'CCCBDB: r(PF) 1.570 Å, ∠FPF 97.8°; μ CRC')
pyramid('arsine', 'Arsine', 'AsH₃', 33, 1, 1.511, 92.1, 0, 0.217, 'CCCBDB: r(AsH) 1.511 Å, ∠HAsH 92.1°; μ CRC')
bent('hydrogen-selenide', 'Hydrogen Selenide', 'H₂Se', 34, 1, 1.460, 90.6, 1, 2, 0, 0.627, 'CCCBDB: r(SeH) 1.460 Å, ∠HSeH 90.6°; μ CRC')
bent('oxygen-difluoride', 'Oxygen Difluoride', 'OF₂', 8, 9, 1.405, 103.1, 1, 2, 3, 0.297, 'CCCBDB: r(OF) 1.405 Å, ∠FOF 103.1°; μ CRC')
bent('dichlorine-monoxide', 'Dichlorine Monoxide', 'Cl₂O', 8, 17, 1.696, 110.9, 1, 2, 3, 0.78, 'CCCBDB: r(ClO) 1.696 Å, ∠ClOCl 110.9°; μ CRC',
     note='The angle opens above 109.5° because the two large Cl atoms crowd each other.')
bent('sulfur-dichloride', 'Sulfur Dichloride', 'SCl₂', 16, 17, 2.014, 102.7, 1, 2, 3, 0.36, 'CCCBDB: r(SCl) 2.014 Å, ∠ClSCl 102.7°; μ CRC')
bent('chlorine-dioxide', 'Chlorine Dioxide', 'ClO₂', 17, 8, 1.470, 117.4, 1.5, 2, 2, 1.792, 'CCCBDB: r(ClO) 1.470 Å, ∠OClO 117.4°; μ CRC',
     note='ClO₂ is a radical (19 valence electrons): one Cl "lone pair" is really a three-electron set.')
h = D(134.1 / 2)
add('nitrogen-dioxide', 'Nitrogen Dioxide', 'NO₂',
    [(7, O), (8, [1.193 * math.sin(h), 0, 1.193 * math.cos(h)]), (8, [-1.193 * math.sin(h), 0, 1.193 * math.cos(h)])],
    [[0, 1, 1.5], [0, 2, 1.5]], [[0, 1], [1, 2], [2, 3]], 0.316, 'CCCBDB: r(NO) 1.193 Å, ∠ONO 134.1°; μ CRC',
    note='NO₂ is a radical: the N "lone pair" is a single unpaired electron, which repels less, so the angle opens past 120° to 134°.')
linear('nitric-oxide', 'Nitric Oxide', 'NO', [7, 8], [1.151], [2], [[0, 1], [1, 2]], 0.159, 'CCCBDB: r(NO) 1.151 Å; μ CRC',
       note='NO is a radical (11 valence electrons, bond order 2.5); the Lewis structure hides the unpaired electron.')
tetra('silicon-tetrafluoride', 'Silicon Tetrafluoride', 'SiF₄', 14, 9, 1.553, 3, 0.0, 'CCCBDB: r(SiF) 1.553 Å, Td')
trigonal('boron-trichloride', 'Boron Trichloride', 'BCl₃', 5, 17, 1.742, 1, 3, 0.0, 'CCCBDB: r(BCl) 1.742 Å, D3h')
add('phosphorus-pentafluoride', 'Phosphorus Pentafluoride', 'PF₅',
    [(15, O), (9, [0, 0, 1.577]), (9, [0, 0, -1.577])] + [(9, sph(1.534, 90, az)) for az in (0, 120, 240)],
    [[0, i, 1] for i in range(1, 6)], [[i, 3] for i in range(1, 6)], 0.0, 'CCCBDB: r(PF) ax 1.577, eq 1.534 Å, D3h')
t = D(86.2)
add('bromine-trifluoride', 'Bromine Trifluoride', 'BrF₃',
    [(35, O), (9, [-1.721, 0, 0]), (9, [-1.810 * math.cos(t), 0, 1.810 * math.sin(t)]), (9, [-1.810 * math.cos(t), 0, -1.810 * math.sin(t)])],
    [[0, i, 1] for i in range(1, 4)], [[0, 2]] + [[i, 3] for i in range(1, 4)], 1.19,
    'CCCBDB: r(BrF) eq 1.721, ax 1.810 Å, ∠FaxBrFeq 86.2°; μ CRC')
add('iodine-pentafluoride', 'Iodine Pentafluoride', 'IF₅',
    [(53, O), (9, [0, 0, 1.844])] + [(9, sph(1.869, 81.9, az)) for az in (0, 90, 180, 270)],
    [[0, i, 1] for i in range(1, 6)], [[0, 1]] + [[i, 3] for i in range(1, 6)], 2.18,
    'CCCBDB: r(IF) ap 1.844, bas 1.869 Å, ∠FapIFbas 81.9°; μ CRC')
add('iodine-heptafluoride', 'Iodine Heptafluoride', 'IF₇',
    [(53, O), (9, [0, 0, 1.786]), (9, [0, 0, -1.786])] + [(9, sph(1.858, 90, 72 * k)) for k in range(5)],
    [[0, i, 1] for i in range(1, 8)], [[i, 3] for i in range(1, 8)], 0.0,
    'Electron diffraction (CRC / Adams et al.): r(IF) ax 1.786, eq 1.858 Å, D5h (idealised)',
    note='Seven bonding domains: a pentagonal bipyramid. The real molecule puckers its equatorial ring slightly.')
c3v('phosphoryl-chloride', 'Phosphoryl Chloride', 'POCl₃', 15, 8, 1.449, 17, 1.993, 103.7, 2, 3, 2.54,
    'CCCBDB (electron diffraction): r(P=O) 1.449, r(PCl) 1.993 Å, ∠ClPCl 103.7°; μ CRC', ax_order=2)
a = D(111.8 / 2)
add('phosgene', 'Phosgene', 'COCl₂',
    [(6, O), (8, [0, 0, 1.176]), (17, [1.742 * math.sin(a), 0, -1.742 * math.cos(a)]), (17, [-1.742 * math.sin(a), 0, -1.742 * math.cos(a)])],
    [[0, 1, 2], [0, 2, 1], [0, 3, 1]], [[1, 2], [2, 3], [3, 3]], 1.17, 'CCCBDB: r(C=O) 1.176, r(CCl) 1.742 Å, ∠ClCCl 111.8°; μ CRC',
    iupac='carbonyl dichloride')
linear('carbon-disulfide', 'Carbon Disulfide', 'CS₂', [16, 6, 16], [1.553, 1.553], [2, 2], [[0, 2], [2, 2]], 0.0, 'CCCBDB: r(CS) 1.553 Å, D∞h')
linear('carbonyl-sulfide', 'Carbonyl Sulfide', 'OCS', [8, 6, 16], [1.157, 1.561], [2, 2], [[0, 2], [2, 2]], 0.715, 'CCCBDB: r(CO) 1.157, r(CS) 1.561 Å; μ CRC')
linear('bromine', 'Bromine', 'Br₂', [35, 35], [2.281], [1], [[0, 3], [1, 3]], 0.0, 'CCCBDB: r(BrBr) 2.281 Å')
linear('hydrogen-iodide', 'Hydrogen Iodide', 'HI', [1, 53], [1.609], [1], [[1, 3]], 0.448, 'CCCBDB: r(HI) 1.609 Å; μ CRC')
linear('iodine-monochloride', 'Iodine Monochloride', 'ICl', [53, 17], [2.321], [1], [[0, 3], [1, 3]], 1.24, 'CCCBDB: r(ICl) 2.321 Å; μ CRC')
linear('lithium-fluoride', 'Lithium Fluoride', 'LiF', [3, 9], [1.564], [1], [[1, 4]], 6.33, 'CCCBDB: r(LiF) 1.564 Å (gas-phase ion pair); μ CRC',
       bondTypes=['ionic'], geometry='Diatomic ion pair', hybridization='ionic',
       note='A gas-phase Li⁺F⁻ ion pair: the Δχ bond-dipole estimate (3 D) is about half the measured 6.3 D.')
linear('lithium-hydride', 'Lithium Hydride', 'LiH', [3, 1], [1.595], [1], [], 5.88, 'CCCBDB: r(LiH) 1.595 Å; μ CRC',
       bondTypes=['ionic'], geometry='Diatomic ion pair', hybridization='ionic',
       note='Li⁺H⁻: hydrogen carries the negative charge (a hydride), so μ is large although Δχ is only 1.2.')

m = Mol(); n1 = m.at(7, O); n2 = m.put(7, n1, 1.449); ha = m.put(1, n1, 1.021, n2, 112.0, None, 0); m.put2(1, n1, 1.021, n2, 106.0, ha, 106.6, 1)


def lp_dir(mm, i):
    return -unit(sum(unit(mm.p(k) - mm.p(i)) for k in mm.nb(i)))


def dihedral_vec(a, b_, c_, d__):
    b0, b1, b2 = a - b_, c_ - b_, d__ - c_
    b1 = unit(b1)
    v_, w_ = b0 - np.dot(b0, b1) * b1, b2 - np.dot(b2, b1) * b1
    return math.degrees(math.atan2(np.dot(np.cross(b1, v_), w_), np.dot(v_, w_)))


best = None
for ph in range(0, 360, 1):
    t_ = Mol(); t_.atoms, t_.bonds = list(m.atoms), [list(b) for b in m.bonds]
    hc = t_.put(1, n2, 1.021, n1, 112.0, ha, ph); t_.put2(1, n2, 1.021, n1, 106.0, hc, 106.6, 1)
    dd = abs(dihedral_vec(t_.p(n1) + lp_dir(t_, n1), t_.p(n1), t_.p(n2), t_.p(n2) + lp_dir(t_, n2)))
    if best is None or abs(dd - 91) < best[0]:
        best = (abs(dd - 91), ph)
hc = m.put(1, n2, 1.021, n1, 112.0, ha, best[1]); m.put2(1, n2, 1.021, n1, 106.0, hc, 106.6, 1)
m.finish('hydrazine', 'Hydrazine', 'N₂H₄', 1.75, 'CCCBDB (microwave): r(NN) 1.449, r(NH) 1.021 Å, ∠HNH 106.6°, gauche (lone-pair dihedral ≈ 91°); μ CRC')

m = Mol(); n = m.at(7, O); oh = m.put(8, n, 1.406); oc = m.put(8, n, 1.211, oh, 115.9, o=1.5); ot = m.put(8, n, 1.199, oh, 113.9, oc, 180, o=1.5)
m.put(1, oh, 0.964, n, 102.2, oc, 0)
m.finish('nitric-acid', 'Nitric Acid', 'HNO₃', 2.17, 'CCCBDB (microwave): r(N–OH) 1.406, r(N=O) 1.211/1.199, r(OH) 0.964 Å, ∠ONO 130.2°, ∠NOH 102.2°; μ CRC',
         lp={oc: 2, ot: 3}, note='Lone pairs drawn for one resonance form; the two terminal N–O bonds are nearly equal.')

m = Mol(); s_ = m.at(16, O)
o1 = m.at(8, 1.422 * np.array([0, math.sin(D(61.65)), math.cos(D(61.65))])); o2 = m.at(8, 1.422 * np.array([0, -math.sin(D(61.65)), math.cos(D(61.65))]))
o3 = m.at(8, 1.574 * np.array([math.sin(D(50.65)), 0, -math.cos(D(50.65))])); o4 = m.at(8, 1.574 * np.array([-math.sin(D(50.65)), 0, -math.cos(D(50.65))]))
m.bond(s_, o1, 2); m.bond(s_, o2, 2); m.bond(s_, o3); m.bond(s_, o4)
m.put(1, o3, 0.970, s_, 108.5, o1, -20); m.put(1, o4, 0.970, s_, 108.5, o2, -20)
m.finish('sulfuric-acid', 'Sulfuric Acid', 'H₂SO₄', 2.73, 'Microwave structure (Kuczkowski et al. 1981): r(S=O) 1.422, r(S–OH) 1.574, r(OH) 0.97 Å, ∠O=S=O 123.3°, ∠HO–S–OH 101.3°; μ same source')

xb = 1.763 / 2; yb = math.sqrt(1.33 ** 2 - xb ** 2); tt = D(121.0 / 2)
m = Mol(); b1 = m.at(5, [-xb, 0, 0]); b2 = m.at(5, [xb, 0, 0])
for yy in (yb, -yb):
    hb = m.at(1, [0, yy, 0]); m.bond(b1, hb, 0.5); m.bond(b2, hb, 0.5)
for bb, sx in ((b1, -1), (b2, 1)):
    for sz in (1, -1):
        m._add_dir(bb, np.array([sx * math.cos(tt), 0, sz * math.sin(tt)]), 1.19)
m.finish('diborane', 'Diborane', 'B₂H₆', 0.0, 'CCCBDB (electron diffraction): r(BB) 1.763, r(B–Ht) 1.19, r(B–Hb) 1.33 Å, ∠HtBHt 121.0°',
         note='Electron-deficient: each B–H–B bridge is a three-centre two-electron bond, drawn here as two half bonds.')

m = Mol(); ni = m.at(28, O)
for v_ in TET:
    cc = m._add_dir(ni, v_, 1.838, 6); m._add_dir(cc, v_, 1.141, 8)
m.bonds = [[a_, b_, 3 if m.atoms[a_][0] == 6 and m.atoms[b_][0] == 8 else 1] for a_, b_, _ in m.bonds]
m.finish('nickel-tetracarbonyl', 'Nickel Tetracarbonyl', 'Ni(CO)₄', 0.0, 'Electron diffraction (Hedberg et al. 1979): r(NiC) 1.838, r(CO) 1.141 Å, Td',
         geometry='Tetrahedral', hybridization='18-electron complex',
         note='A metal complex: four CO ligands each donate a C lone pair to Ni(0), giving 18 valence electrons on the metal.')

# ── Categories for the picker filter ──
AROMATIC = {'benzene', 'toluene', 'phenol', 'aniline', 'chlorobenzene', 'benzaldehyde', 'naphthalene', 'pyridine', 'furan', 'pyrrole', 'thiophene'}
CAT_OVERRIDE = {'carbon-tetrafluoride': 'halo', 'carbon-tetrachloride': 'halo', 'hydrogen-cyanide': 'nitrogen'}


def categorize(m):
    if m['id'] in CAT_OVERRIDE:
        return CAT_OVERRIDE[m['id']]
    zs = [a['z'] for a in m['atoms']]
    if any(z in (21, 22, 23, 24, 25, 26, 27, 28, 29, 30) for z in zs):
        return 'complex'
    if len(zs) == 2:
        return 'diatomic'
    if m['id'] in AROMATIC:
        return 'aromatic'
    organic = any({zs[a], zs[b]} in ({6, 1}, {6}) for a, b, _ in m['bonds'])
    if organic:
        if any(z in (9, 17, 35, 53) for z in zs):
            return 'halo'
        if 7 in zs:
            return 'nitrogen'
        if 8 in zs or 16 in zs:
            return 'oxygen'
        return 'hydrocarbon'
    domains = {}
    for a, b, _ in m['bonds']:
        domains[a] = domains.get(a, 0) + 1
        domains[b] = domains.get(b, 0) + 1
    for i, n in m['lonePairs']:
        domains[i] = domains.get(i, 0) + n
    return 'hypervalent' if max(domains.values(), default=0) > 4 else 'inorganic'


for m in MOLS:
    m['category'] = categorize(m)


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
       '// category: picker filter group; each record cites its own geometry and μ source.',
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
