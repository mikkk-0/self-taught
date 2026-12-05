#!/usr/bin/env python3
"""Finite sanity checks for lecture statements; these do not replace proofs."""
import itertools
import math
import random


def check_planar_duality():
    rng = random.Random(20261205)
    checked = 0
    for rim in range(3, 7):
        hub = rim
        faces = [[hub,i,(i+1)%rim] for i in range(rim)] + [list(range(rim))]
        incidences = {}
        for f, vertices in enumerate(faces):
            for i,u in enumerate(vertices):
                e = tuple(sorted((u,vertices[(i+1)%len(vertices)])))
                incidences.setdefault(e,[]).append(f)
        edges = sorted(incidences)
        assert all(len(incidences[e]) == 2 for e in edges)
        target = sum((len(face)%2)<<f for f,face in enumerate(faces))
        for _ in range(6):
            weights = [rng.randrange(6) for e in edges]
            cut = max(sum(w for (u,v),w in zip(edges,weights) if ((mask>>u)^(mask>>v))&1)
                      for mask in range(1<<(rim+1)))
            join = math.inf
            for mask in range(1<<len(edges)):
                parity = 0
                cost = 0
                for i,e in enumerate(edges):
                    if (mask>>i)&1:
                        a,b = incidences[e]
                        parity ^= (1<<a)^(1<<b)
                        cost += weights[i]
                if parity == target:
                    join = min(join,cost)
            assert cut == sum(weights)-join
            checked += 1
    return checked


def check_cheeger():
    # NumPy is optional for building the course, required only for this check.
    import numpy as np
    checked = 0
    for n in range(3,11):
        a = np.zeros((n,n))
        for i in range(n):
            a[i,(i+1)%n] = a[(i+1)%n,i] = 1
        p = a/2
        values = np.linalg.eigvalsh(p)
        gamma = 1-values[-2]
        phi = min(sum(a[u,v] for u in range(n) for v in range(n)
                      if ((mask>>u)&1) and not ((mask>>v)&1))/(2*mask.bit_count())
                  for mask in range(1,1<<n) if mask.bit_count() <= n//2)
        assert gamma/2 <= phi+1e-10
        assert phi <= math.sqrt(2*gamma)+1e-10
        # Lazy walks contract on the orthogonal complement of constants.
        lazy = (np.eye(n)+p)/2
        pi = np.full((n,n),1/n)
        bound = 1-gamma/2
        for t in (1,2,5):
            assert np.linalg.norm(np.linalg.matrix_power(lazy,t)-pi,2) <= bound**t+1e-10
        checked += 1
    return checked


def main():
    q = math.exp(2.5)*2**2.5*(3/4)**30
    assert q < 1/50 and 2*q/(1-q) < 1
    assert 113*math.log(2)-2**14/200 < 0
    assert .25+2*.1+.1**2 < .5
    print('OK:',check_planar_duality(),'weighted planar duality instances;',
          check_cheeger(),'spectral/expansion instances; random and zig-zag constants')

if __name__ == '__main__':
    main()
