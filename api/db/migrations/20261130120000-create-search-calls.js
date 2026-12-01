'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    // One row per All Comics / Find Missing search (services/searchMetrics.ts)
    await queryInterface.createTable('SearchCalls', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },

      // The search as the cache sees it (lowercase, single spaces); nothing about who searched
      query: {
        allowNull: false,
        type: Sequelize.STRING(200),
      },

      model: {
        allowNull: false,
        type: Sequelize.STRING(64),
      },

      promptVersion: {
        allowNull: false,
        type: Sequelize.INTEGER,
      },

      // Answered from a saved list, without asking Claude
      cached: {
        allowNull: false,
        type: Sequelize.BOOLEAN,
      },

      durationMs: {
        allowNull: false,
        type: Sequelize.INTEGER,
      },

      // Only for answers from Claude
      inputTokens: {
        allowNull: true,
        type: Sequelize.INTEGER,
      },

      outputTokens: {
        allowNull: true,
        type: Sequelize.INTEGER,
      },

      resultCount: {
        allowNull: false,
        type: Sequelize.INTEGER,
      },

      // ok, empty, invalid (a reply with no usable list) or error (the request failed)
      outcome: {
        allowNull: false,
        type: Sequelize.STRING(16),
      },

      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
    });

    await queryInterface.addIndex('SearchCalls', ['createdAt']);
  },

  down: queryInterface => queryInterface.dropTable('SearchCalls'),
};