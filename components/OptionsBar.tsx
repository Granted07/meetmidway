import type { AmenityValue, Goal } from "../lib/types";

type OptionsBarProps = {
  venueType: AmenityValue;
  goal: Goal;
  setVenueType: (value: AmenityValue) => void;
  changeGoal: (value: Goal) => void;
};

export default function OptionsBar({
  venueType,
  goal,
  setVenueType,
  changeGoal,
}: OptionsBarProps) {
  return (
    <div className="options">
      <label className="field">
        <span>Place type</span>
        <select
          value={venueType}
          onChange={(event) => setVenueType(event.target.value as AmenityValue)}
        >
          <option value="cafe|restaurant">Cafés and restaurants</option>
          <option value="cafe">Cafés</option>
          <option value="restaurant">Restaurants</option>
          <option value="pub|bar">Pubs and bars</option>
          <option value="library|community_centre">Libraries and community centres</option>
        </select>
      </label>
      <label className="field">
        <span>Best means</span>
        <select
          value={goal}
          onChange={(event) => changeGoal(event.target.value as Goal)}
        >
          <option value="fair">Nobody travels far</option>
          <option value="total">Least travel overall</option>
        </select>
      </label>
    </div>
  );
}
