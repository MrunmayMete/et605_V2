import fs from 'fs';

const domainModel = JSON.parse(fs.readFileSync('./src/domainModel.json', 'utf8'));
const questions = [];

domainModel.subtopics.forEach(subtopic => {
  subtopic.concepts.forEach(concept => {
    concept.questions.forEach(question => {
      questions.push({
        ...question,
        concept_id: concept.concept_id,
        concept_name: concept.concept_name
      });
    });
  });
});

fs.writeFileSync('./src/questionsRepository.json', JSON.stringify(questions, null, 2));
console.log(`Extracted ${questions.length} questions to src/questionsRepository.json`);
