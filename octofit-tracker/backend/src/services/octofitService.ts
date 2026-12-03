import { Activity, Team, User, Workout } from '../models/index.js';
import { Types } from 'mongoose';

type HttpError = Error & { status: number };

function httpError(status: number, message: string): HttpError {
  return Object.assign(new Error(message), { status });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredString(input: Record<string, unknown>, key: string): string {
  const value = input[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw httpError(400, `${key} is required`);
  }
  return value.trim();
}

function isObjectIdString(value: unknown): value is string {
  return typeof value === 'string' && Types.ObjectId.isValid(value);
}

function activityFocus(type: string): string {
  const normalized = type.trim().toLowerCase();
  if (['run', 'jog', 'cycle', 'cycling', 'walk', 'cardio'].includes(normalized)) return 'endurance';
  if (['strength', 'weights', 'weightlifting', 'resistance'].includes(normalized)) return 'strength';
  if (['yoga', 'mobility', 'stretching'].includes(normalized)) return 'mobility';
  return normalized;
}

export async function listActivities() {
  return Activity.find().lean();
}

export async function createActivity(input: unknown) {
  if (!isRecord(input)) throw httpError(400, 'Activity details are required');

  const userId = requiredString(input, 'userId');
  const teamId = requiredString(input, 'teamId');
  const type = requiredString(input, 'type');
  const minutes = input.minutes;
  if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(teamId)) {
    throw httpError(400, 'userId and teamId must be valid IDs');
  }
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) {
    throw httpError(400, 'minutes must be a positive number');
  }

  const [user, team] = await Promise.all([User.exists({ _id: userId }), Team.exists({ _id: teamId })]);
  if (!user || !team) throw httpError(404, 'User or team not found');

  return Activity.create({
    user: userId,
    team: teamId,
    type,
    minutes,
    points: minutes,
    occurredAt: new Date(),
  });
}

export async function listTeams() {
  return Team.find().lean();
}

export async function createTeam(input: unknown) {
  if (!isRecord(input)) throw httpError(400, 'Team details are required');

  const name = requiredString(input, 'name');
  const mascot = requiredString(input, 'mascot');
  const rawMembers = input.members ?? [];
  if (!Array.isArray(rawMembers) || !rawMembers.every(isObjectIdString)) {
    throw httpError(400, 'members must be an array of valid user IDs');
  }

  const memberIds = [...new Set(rawMembers)];
  if (memberIds.length > 0) {
    const existingMembers = await User.find({ _id: { $in: memberIds } }).select('_id').lean();
    if (existingMembers.length !== memberIds.length) throw httpError(404, 'One or more team members were not found');
  }

  return Team.create({ name, mascot, members: memberIds });
}

export async function getLeaderboard() {
  const [teams, totals] = await Promise.all([
    Team.find().lean(),
    Activity.aggregate<{ _id: Types.ObjectId; totalPoints: number }>([
      { $group: { _id: '$team', totalPoints: { $sum: '$points' } } },
    ]),
  ]);
  const pointsByTeam = new Map(totals.map(({ _id, totalPoints }) => [_id.toString(), totalPoints]));
  return teams
    .map((team) => ({
      teamName: team.name,
      totalPoints: pointsByTeam.get(team._id.toString()) ?? 0,
    }))
    .sort((left, right) => right.totalPoints - left.totalPoints || left.teamName.localeCompare(right.teamName))
    .map((team, index) => ({ ...team, rank: index + 1 }));
}

export async function suggestWorkouts(userEmail: string) {
  const user = await User.findOne({ email: userEmail.trim().toLowerCase() }).lean();
  if (!user) throw httpError(404, 'User not found');

  const [recentActivity, workouts] = await Promise.all([
    Activity.findOne({ user: user._id }).sort({ occurredAt: -1 }).lean(),
    Workout.find().lean(),
  ]);

  const recentFocus = recentActivity ? activityFocus(recentActivity.type) : undefined;
  const goalFocus = user.fitnessGoal.trim().toLowerCase();
  const matchingRecentWorkout = recentFocus
    ? workouts.some((workout) => workout.focus.trim().toLowerCase() === recentFocus)
    : false;
  const preferredFocus = matchingRecentWorkout ? recentFocus : goalFocus;
  const reason = matchingRecentWorkout
    ? `Recommended based on your recent ${recentActivity?.type} activity.`
    : `Recommended to support your ${user.fitnessGoal} fitness goal.`;

  return workouts
    .sort((left, right) => {
      const leftMatches = left.focus.trim().toLowerCase() === preferredFocus;
      const rightMatches = right.focus.trim().toLowerCase() === preferredFocus;
      return Number(rightMatches) - Number(leftMatches) || left.title.localeCompare(right.title);
    })
    .map((workout) => ({ ...workout, reason }));
}

export { User };
