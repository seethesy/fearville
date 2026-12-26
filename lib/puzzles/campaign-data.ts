import type { StoredBoard } from '../rite/bank.ts';

/**
 * The campaign of each game: its levels in the order they are played, fewest
 * moves first, in the text forms of `lib/rite/board-code.ts` and
 * `lib/rite/lab-code.ts`. Everyone plays these very boards, so an entry
 * never changes once players have it; more levels go at the end.
 */
export const CAMPAIGN: { board: StoredBoard[]; lab: StoredBoard[] } = {
  board: [
    { size: 5, code: '022h002v042h102h132h212v242h302h332h.406353' },
    { size: 5, code: '022h033h143h213h322v422v.204353' },
    { size: 5, code: '122h012v032h142h203h213h232h342h422v.307283' },
    { size: 5, code: '022h013h032h142h203h222v312v332h342h.30405360' },
    { size: 5, code: '022h002v032h042h113h203h222v242h332h412v.51736390' },
    { size: 5, code: '122h012v032v113h203h242h322v412v432v.41516370' },
    { size: 5, code: '022h112h203h222v312v332v412v432v.20334060' },
    { size: 5, code: '022h002h032v112h203h243h312v332h.0122507163' },
    { size: 5, code: '222h012v032v112h122v142h232h342h402v422v.1022507293' },
    { size: 5, code: '022h002v032v102h212v233h342h402v.5162733340' },
  ],
  lab: [
    { colors: 3, units: 3, code: 'a.bba.ab.ccc/102102' },
    { colors: 3, units: 3, code: 'a.bcc.ca.bb.a/02241213' },
    { colors: 3, units: 3, code: 'aab.cc.bca.b/03202123' },
    { colors: 3, units: 3, code: 'abb.cab.acc/0313102102' },
    { colors: 3, units: 3, code: 'abc.cbb.caa/1301032012' },
    { colors: 3, units: 3, code: 'abc.aba.ccb/230203101301' },
    { colors: 3, units: 3, code: 'ab.bac.acc.b/031401241213' },
    { colors: 3, units: 3, code: 'aba.abc.cb.c/13120104012423' },
    { colors: 3, units: 3, code: 'aba.ccb.cba/13040304242312' },
    { colors: 3, units: 3, code: 'aba.cbc.cba/0304032324121412' },
  ],
};
