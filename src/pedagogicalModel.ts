import { LearnerState, Action, KC, QuestionType, Question, Concept } from './types';
import { BKT_PARAMS } from './learnerModel';

/**
 * Decides the next pedagogical action based on the learner's response and attempt count.
 * Follows the strict scaffolding flow: Retry -> Hint 1 -> Hint 2 -> Explanation -> Remediation.
 */
export function decideNextAction(
  learner_state: LearnerState,
  question_result: {
    is_correct: boolean;
    type: QuestionType;
    kc: KC;
    attempt_number: number;
    concept_id: string;
  }
): Action {
  const { is_correct, attempt_number, concept_id } = question_result;
  
  const metrics = learner_state.analytics.subtopic_metrics[concept_id];
  const mastery = metrics?.mastery || 0;
  const error_rate = metrics?.error_rate || 0;

  // Section 9: Progression Logic
  const subtopicComplete = mastery >= 0.8;

  if (is_correct) {
    if (subtopicComplete) {
      return 'NEXT_CONCEPT';
    } else {
      return 'NEXT_QUESTION';
    }
  } else {
    // Section 8: Remediation Trigger
    if (error_rate > 0.4 || (mastery < 0.4 && attempt_number >= 3)) {
      return 'REMEDIAL';
    }

    // Scaffolded feedback based on attempt count
    if (attempt_number === 1) return 'RETRY';
    if (attempt_number === 2) return 'HINT_LEVEL_1'; // Directional
    if (attempt_number === 3) return 'HINT_LEVEL_2'; // Analytical
    if (attempt_number === 4) return 'EXPLANATION';
    return 'REMEDIAL';
  }
}

/**
 * Selects the next question adaptively based on KC mastery levels.
 * Priority: Select KC with lowest mastery.
 */
export function selectNextQuestion(
  concept: Concept,
  learner_state: LearnerState,
  isRemedial: boolean = false,
  excludeQuestionId?: string
): Question {
  const questions = concept.questions;
  const metrics = learner_state.analytics.subtopic_metrics[concept.concept_id];
  const mastery = metrics?.mastery || 0;
  const accuracy = metrics?.accuracy || 0;
  const hint_dependency = metrics?.hint_dependency || 0;
  const avg_time = metrics?.avg_time || 0;
  const error_rate = metrics?.error_rate || 0;

  // Section 4 Step 2: Select Difficulty
  let targetDifficulty: 'easy' | 'medium' | 'hard' = 'easy';
  if (mastery >= 0.7) targetDifficulty = 'hard';
  else if (mastery >= 0.4) targetDifficulty = 'medium';

  // Section 4 Step 3: Adjust using Behavior Signals
  // Case A: High hints_used
  if (hint_dependency > 0.4) {
    if (targetDifficulty === 'hard') targetDifficulty = 'medium';
    else if (targetDifficulty === 'medium') targetDifficulty = 'easy';
  }

  // Case B: Guessing (High speed but low accuracy)
  const isGuessing = avg_time < 10 && accuracy < 0.6 && (metrics?.attempts || 0) > 2;
  if (isGuessing) {
    targetDifficulty = 'easy';
  }

  // Case C: Slow but high accuracy
  const isSlowButAccurate = avg_time > 40 && accuracy > 0.8;
  // (We already have targetDifficulty based on mastery, but we could nudge it)

  if (isRemedial) targetDifficulty = 'easy';

  // Section 5: KC-BASED ADAPTATION
  let targetKCs: KC[] = ['KC1', 'KC2'];
  if (mastery >= 0.7) targetKCs = ['KC5', 'KC6'];
  else if (mastery >= 0.4) targetKCs = ['KC3', 'KC4'];

  // 5. Filter candidates by KC and Difficulty
  let candidates = questions.filter(q => 
    targetKCs.includes(q.kc) && 
    q.difficulty === targetDifficulty &&
    q.question_id !== excludeQuestionId
  );
  
  // Fallback 1: If no candidates of target difficulty, try any of that KC
  if (candidates.length === 0) {
    candidates = questions.filter(q => 
      targetKCs.includes(q.kc) && 
      q.question_id !== excludeQuestionId
    );
  }
  
  // Fallback 2: Try any question in the concept (excluding current)
  if (candidates.length === 0) {
    candidates = questions.filter(q => q.question_id !== excludeQuestionId);
  }

  // Fallback 3: Final fallback
  if (candidates.length === 0) {
    candidates = questions;
  }
  
  // 6. Prioritize unseen questions (Avoid repetition)
  const seenIds = new Set(learner_state.interaction_history.map(i => i.question_id));
  const unSeen = candidates.filter(q => !seenIds.has(q.question_id));
  
  if (unSeen.length > 0) {
    return unSeen[Math.floor(Math.random() * unSeen.length)];
  }

  // 7. Then prioritize unanswered questions
  const answeredCorrectly = new Set(
    learner_state.interaction_history
      .filter(i => i.is_correct)
      .map(i => i.question_id)
  );
  
  const unAnswered = candidates.filter(q => !answeredCorrectly.has(q.question_id));
  
  if (unAnswered.length > 0) {
    return unAnswered[Math.floor(Math.random() * unAnswered.length)];
  }
  
  return candidates[Math.floor(Math.random() * candidates.length)];
}

/**
 * Maps error types to specific pedagogical actions/messages (Section 10).
 */
export function getErrorAdaptation(error_type: string): string {
  switch (error_type) {
    case "pattern_misidentification":
      return "Observe the pattern again. How does each step change?";
    case "rule_error":
      return "Check the differences between consecutive numbers.";
    case "arithmetic_error":
      return "Let's re-calculate the next step carefully.";
    case "visual_error":
      return "Look at the dots/shapes. How many are added in each row?";
    case "conceptual_error":
      return "Remember the core rule we discovered earlier.";
    case "guessing":
      return "Try to find a consistent rule instead of guessing.";
    default:
      return "Let's try one more time!";
  }
}
