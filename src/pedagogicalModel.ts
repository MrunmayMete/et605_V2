import { LearnerState, Action, KC, QuestionType, Question, Concept } from './types';

export function decideNextAction(
  learner_state: LearnerState,
  question_result: {
    is_correct: boolean;
    type: QuestionType;
    kc: KC;
    attempt_number: number;
  }
): Action {
  const { is_correct, attempt_number } = question_result;
  const currentConceptId = learner_state.current_concept;
  const conceptMastery = learner_state.concept_mastery[currentConceptId] || 0;

  if (is_correct) {
    if (conceptMastery >= 0.8) {
      return 'NEXT_CONCEPT';
    } else {
      return 'NEXT_QUESTION';
    }
  } else {
    // Pedagogical Action Based on Attempt (Step 7.1)
    if (attempt_number === 1) return 'RETRY';
    if (attempt_number === 2) return 'HINT_LEVEL_1';
    if (attempt_number === 3) return 'HINT_LEVEL_2';
    if (attempt_number === 4) return 'EXPLANATION';
    return 'REMEDIAL';
  }
}

export function selectNextQuestion(
  concept: Concept,
  learner_state: LearnerState,
  isRemedial: boolean = false
): Question {
  const currentKC = concept.questions[0]?.kc; // Assuming one KC per concept for simplicity in selection
  const kcMastery = learner_state.kc_mastery[currentKC] || 0;
  
  // Step 4.1 — Select Question Based on KC Mastery
  let targetTypes: QuestionType[] = [];
  
  if (isRemedial) {
    targetTypes = ['pattern_recognition'];
  } else if (kcMastery < 0.4) {
    targetTypes = ['pattern_recognition'];
  } else if (kcMastery < 0.7) {
    targetTypes = ['pattern_extension'];
  } else {
    targetTypes = ['rule_identification', 'explanation', 'relationship'];
  }
  
  const questions = concept.questions;
  
  // Filter by type
  let candidates = questions.filter(q => targetTypes.includes(q.type));
  
  // Fallback if no questions of target type exist in this concept
  if (candidates.length === 0) {
    candidates = questions;
  }
  
  // Pick one that hasn't been answered correctly yet if possible
  const answeredCorrectly = new Set(
    learner_state.interaction_history
      .filter(i => i.is_correct)
      .map(i => i.question_id)
  );
  
  const unAnswered = candidates.filter(q => !answeredCorrectly.has(q.question_id));
  if (unAnswered.length > 0) return unAnswered[Math.floor(Math.random() * unAnswered.length)];
  
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function getErrorAdaptation(error_type: string): string {
  switch (error_type) {
    case "pattern_misidentification":
      return "It looks like the pattern was misidentified. Try looking at the sequence again—how does each number relate to the one before it?";
    case "rule_error":
      return "The rule you applied might be slightly off. Compare your rule with the sequence: does it work for every single step, or just the first one?";
    case "arithmetic_error":
      return "Double-check your math! A small calculation error can change the whole pattern. Let's try adding or multiplying again carefully.";
    case "visual_error":
      return "Look closely at the visual representation. Count the dots or shapes in each row or stack—is there a consistent growth you can see?";
    case "conceptual_error":
      return "This concept can be tricky! Let's think about the core idea again. Remember how we defined this pattern in the introduction?";
    case "guessing":
      return "Don't worry if you're unsure! Instead of guessing, try to find the difference between the first few numbers. What stays the same?";
    default:
      return "Let's try again with a bit more focus. You're doing great!";
  }
}
