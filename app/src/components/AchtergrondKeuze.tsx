import { ACHTERGROND, type Achtergrond } from '../core/kaartAchtergrond'

/** Keuze van de achtergrondkaart, als paneel rechtsboven over de kaart (in een .kaart-wrap) */
export function AchtergrondKeuze({ naam, waarde, onKies }: { naam: string; waarde: Achtergrond; onKies: (a: Achtergrond) => void }) {
  return (
    <div className="kaart-achtergrond" role="radiogroup" aria-label="Achtergrond">
      <div className="kaart-achtergrond-kop">Achtergrond</div>
      {(Object.keys(ACHTERGROND) as Achtergrond[]).map((k) => (
        <label key={k}><input type="radio" name={naam} checked={waarde === k} onChange={() => onKies(k)} /> {ACHTERGROND[k].label}</label>
      ))}
    </div>
  )
}
