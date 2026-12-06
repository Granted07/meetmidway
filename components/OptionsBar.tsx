import Segmented from "./Segmented";
import type { AmenityValue, Goal } from "../lib/types";

const PLACE_OPTIONS: ReadonlyArray<{ value: AmenityValue; label: string }> = [
  { value: "cafe|restaurant", label: "Any" },
  { value: "cafe", label: "Coffee" },
  { value: "restaurant", label: "Eat" },
  { value: "pub|bar", label: "Drink" },
  { value: "library|community_centre", label: "Quiet" },
];

const GOAL_OPTIONS: ReadonlyArray<{ value: Goal; label: string }> = [
  { value: "fair", label: "Fair" },
  { value: "total", label: "Swift" },
];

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
      <Segmented
        label="Kind of place"
        options={PLACE_OPTIONS}
        value={venueType}
        onChange={setVenueType}
      />
      <Segmented
        label="Fair means nobody travels far. Swift means the least travel overall."
        options={GOAL_OPTIONS}
        value={goal}
        onChange={changeGoal}
      />
    </div>
  );
}
