import { getJson } from '../api/client.js';
import { CapabilityCard } from './CapabilityCard.js';

type WorkoutSuggestion = {
  title: string;
  focus: string;
  minutes: number;
  difficulty: string;
  reason: string;
};

function loadWorkoutSuggestions() {
  const email = encodeURIComponent('mona@example.com');
  return getJson<{ suggestions: WorkoutSuggestion[] }>(`/api/workouts/suggestions/${email}`)
    .then(({ suggestions }) => suggestions);
}

export default function Workouts() {
  return (
    <CapabilityCard
      title="Workout suggestions"
      description="Recommend workouts from activity patterns."
      emptyMessage="No workout suggestions available."
      load={loadWorkoutSuggestions}
      renderItem={(workout) => `${workout.title} · ${workout.focus} · ${workout.minutes} minutes · ${workout.difficulty}. ${workout.reason}`}
    />
  );
}
