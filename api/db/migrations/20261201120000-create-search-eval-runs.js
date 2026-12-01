'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    // One row per npm run eval:search (services/searchEvalStore.ts)
    await queryInterface.createTable('SearchEvalRuns', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },

      // The run's file in evals/search/results, so importing it twice keeps one row
      fileName: {
        allowNull: false,
        unique: true,
        type: Sequelize.STRING(160),
      },

      model: {
        allowNull: false,
        type: Sequelize.STRING(64),
      },

      promptVersion: {
        allowNull: false,
        type: Sequelize.INTEGER,
      },

      // The overall scores (EvalSummary in services/searchEval.ts)
      summary: {
        allowNull: false,
        type: Sequelize.JSONB,
      },

      // Each test search's scores (CaseResult in services/searchEval.ts)
      results: {
        allowNull: false,
        type: Sequelize.JSONB,
      },

      // When the eval ran
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
    });

    await queryInterface.addIndex('SearchEvalRuns', ['createdAt']);
  },

  down: queryInterface => queryInterface.dropTable('SearchEvalRuns'),
};