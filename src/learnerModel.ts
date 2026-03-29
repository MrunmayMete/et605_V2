import { LearnerState, Interaction, KC, ErrorType, Question } from './types';

export const INITIAL_LEARNER_STATE = (userId: string): LearnerState => ({
  learner_id: userId,
  current_concept: 'counting_numbers',
  concept_mastery: {},
  kc_mastery: {
    KC1: 0,
    KC2: 0,
    KC3: 0,
    KC4: 0,
    KC5: 0,
    KC6: 0,
  },
  performance: {
    total_attempts: 0,
    correct_answers: 0,
    accuracy: 0,
  },
  behavior: {
    hints_used: 0,
    avg_time_per_question: 0,
    attempts_per_question: 0,
  },
  error_profile: {
    pattern_misidentification: 0,
    rule_error: 0,
    arithmetic_error: 0,
    visual_error: 0,
    conceptual_error: 0,
    guessing: 0,
  },
  interaction_history: [],
  has_taken_prior_test: false,
  streak: 0,
  last_active_date: null,
});

export function detectErrorType(question: Question, user_response: string): ErrorType {
  // Simple dummy classification logic
  if (!user_response || user_response.trim() === '') return 'guessing';
  
  const qType = question.type;
  if (qType === 'pattern_recognition') return 'pattern_misidentification';
  if (qType === 'rule_identification') return 'rule_error';
  if (qType === 'visual_interpretation') return 'visual_error';
  if (qType === 'explanation' || qType === 'relationship') return 'conceptual_error';
  
  // Default to arithmetic if it's a number extension
  return 'arithmetic_error';
}

export function updateLearnerModel(
  learner_state: LearnerState,
  question_result: {
    is_correct: boolean;
    question_id: string;
    concept_id: string;
    kc: KC;
    response: string;
    attempt_number: number;
    time_taken: number;
    hint_used: number;
    error_type: ErrorType | null;
  }
): LearnerState {
  const newState = { ...learner_state };
  const { is_correct, kc, concept_id, error_type } = question_result;

  // Update performance
  newState.performance.total_attempts += 1;
  if (is_correct) {
    newState.performance.correct_answers += 1;
  }
  newState.performance.accuracy = newState.performance.correct_answers / newState.performance.total_attempts;

  // Update mastery
  const masteryChange = is_correct ? 0.08 : -0.04;
  
  // Update KC mastery
  newState.kc_mastery[kc] = Math.min(1, Math.max(0, (newState.kc_mastery[kc] || 0) + masteryChange));
  
  // Update Concept mastery
  newState.concept_mastery[concept_id] = Math.min(1, Math.max(0, (newState.concept_mastery[concept_id] || 0) + masteryChange));

  // Update behavior
  newState.behavior.hints_used += question_result.hint_used;
  newState.behavior.attempts_per_question = newState.performance.total_attempts / (newState.interaction_history.length + 1);
  // Average time (simplified)
  newState.behavior.avg_time_per_question = (newState.behavior.avg_time_per_question * newState.interaction_history.length + question_result.time_taken) / (newState.interaction_history.length + 1);

  // Update error profile
  if (!is_correct && error_type) {
    newState.error_profile[error_type] += 1;
  }

  // Log interaction
  const interaction: Interaction = {
    question_id: question_result.question_id,
    concept_id: question_result.concept_id,
    kc: question_result.kc,
    response: question_result.response,
    is_correct: question_result.is_correct,
    attempt_number: question_result.attempt_number,
    time_taken: question_result.time_taken,
    hint_used: question_result.hint_used,
    error_type: question_result.error_type,
  };
  newState.interaction_history.push(interaction);

  // Update streak
  const today = new Date().toISOString().split('T')[0];
  if (newState.last_active_date !== today) {
    if (newState.last_active_date) {
      const lastDate = new Date(newState.last_active_date);
      const diffTime = Math.abs(new Date(today).getTime() - lastDate.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      
      if (diffDays === 1) {
        newState.streak += 1;
      } else if (diffDays > 1) {
        newState.streak = 1;
      }
    } else {
      newState.streak = 1;
    }
    newState.last_active_date = today;
  }

  return newState;
}
