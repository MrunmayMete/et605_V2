import { LearnerState, Interaction, KC, ErrorType, Question } from './types';

// BKT Parameters (Section 8)
export const BKT_PARAMS = {
  P_G: 0.25, // Guess Probability
  P_S: 0.1,  // Slip Probability
  P_T: 0.2,  // Learning Probability
  P_L0: 0.3, // Default Prior Knowledge
  MASTERY_THRESHOLD: 0.8,
  ATTENUATION_FACTOR: 0.5, // Gain reduction per hint
  DECREMENT_FACTOR: 0.05,  // Slight decrement for incorrect
};

export const INITIAL_LEARNER_STATE = (userId: string): LearnerState => ({
  learner_id: userId,
  current_concept: 'counting_numbers',
  concept_mastery: {},
  kc_states: {
    KC1: { p_l: BKT_PARAMS.P_L0, attempts: 0, hint_count: 0, error_history: [] },
    KC2: { p_l: BKT_PARAMS.P_L0, attempts: 0, hint_count: 0, error_history: [] },
    KC3: { p_l: BKT_PARAMS.P_L0, attempts: 0, hint_count: 0, error_history: [] },
    KC4: { p_l: BKT_PARAMS.P_L0, attempts: 0, hint_count: 0, error_history: [] },
    KC5: { p_l: BKT_PARAMS.P_L0, attempts: 0, hint_count: 0, error_history: [] },
    KC6: { p_l: BKT_PARAMS.P_L0, attempts: 0, hint_count: 0, error_history: [] },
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
  analytics: {
    subtopic_metrics: {},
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

/**
 * Mastery Update Function (Section 9)
 * - Increment for correct responses
 * - Attenuated gain if hints were used
 * - Slight decrement for incorrect responses
 */
export function update_mastery(p_l_prev: number, correct: boolean, hint_level: number = 0): number {
  const { P_G, P_S, P_T, ATTENUATION_FACTOR, DECREMENT_FACTOR } = BKT_PARAMS;
  
  if (correct) {
    // Standard BKT update for correct response
    const p_l_obs = (p_l_prev * (1 - P_S)) / ((p_l_prev * (1 - P_S)) + ((1 - p_l_prev) * P_G));
    
    // Attenuate the learning gain (P_T) based on hints
    // If hints were used, the "learning" from this step is reduced
    const attenuation = Math.pow(ATTENUATION_FACTOR, hint_level);
    const p_t_effective = P_T * attenuation;
    
    const p_l_new = p_l_obs + (1 - p_l_obs) * p_t_effective;
    return Math.min(0.99, p_l_new);
  } else {
    // Slight decrement for incorrect response instead of full BKT update if requested
    // But standard BKT already handles incorrect responses by lowering P_L
    // The user specifically asked for "slight decrement"
    const p_l_new = Math.max(0.01, p_l_prev - DECREMENT_FACTOR);
    return p_l_new;
  }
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

  // 1. Update overall performance
  newState.performance.total_attempts += 1;
  if (is_correct) {
    newState.performance.correct_answers += 1;
  }
  newState.performance.accuracy = newState.performance.correct_answers / newState.performance.total_attempts;

  // 2. Log interaction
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
  
  // 3. Update KC State using BKT (Section 9)
  const kcState = newState.kc_states[kc];
  kcState.attempts += 1;
  kcState.hint_count += question_result.hint_used;
  if (!is_correct && error_type) {
    kcState.error_history.push(error_type);
  }
  
  // Apply Mastery Update
  kcState.p_l = update_mastery(kcState.p_l, is_correct, question_result.hint_used);

  // 4. Update Concept Mastery based on BKT and Section 3 formula
  // A concept is mastered if all its KCs are mastered, or we can average them
  // For simplicity, we'll use the average P_L of relevant KCs
  const allKCs: KC[] = ['KC1', 'KC2', 'KC3', 'KC4', 'KC5', 'KC6'];
  const avgPL = allKCs.reduce((sum, k) => sum + newState.kc_states[k].p_l, 0) / allKCs.length;
  newState.concept_mastery[concept_id] = avgPL;

  // 4.1 Compute Derived Metrics for the current subtopic (Section 2)
  const subtopicInteractions = newState.interaction_history.filter(i => i.concept_id === concept_id);
  const attempted = subtopicInteractions.length;
  const correct = subtopicInteractions.filter(i => i.is_correct).length;
  const wrong = attempted - correct;
  const hints_used = subtopicInteractions.reduce((sum, i) => sum + i.hint_used, 0);
  const duration_sec = subtopicInteractions.reduce((sum, i) => sum + i.time_taken, 0) / 1000;

  const accuracy = attempted > 0 ? correct / attempted : 0;
  const hint_dependency = attempted > 0 ? hints_used / attempted : 0;
  const error_rate = attempted > 0 ? wrong / attempted : 0;
  const avg_time = attempted > 0 ? duration_sec / attempted : 0;
  const efficiency = accuracy * (1 - hint_dependency);

  // Mastery Calculation (Section 3)
  const mastery = (0.6 * accuracy) + (0.4 * (1 - hint_dependency));

  newState.analytics.subtopic_metrics[concept_id] = {
    accuracy,
    hint_dependency,
    error_rate,
    avg_time,
    efficiency,
    mastery,
    attempts: attempted
  };

  // 5. Update behavior
  newState.behavior.hints_used += question_result.hint_used;
  newState.behavior.attempts_per_question = newState.performance.total_attempts / newState.interaction_history.length;
  newState.behavior.avg_time_per_question = (newState.behavior.avg_time_per_question * (newState.interaction_history.length - 1) + question_result.time_taken) / newState.interaction_history.length;

  // 6. Update error profile
  if (!is_correct && error_type) {
    newState.error_profile[error_type] += 1;
  }

  // 7. Update streak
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
