'use strict';

module.exports = {
  up: (queryInterface, Sequelize) => queryInterface.createTable('SearchResults', {
    // A hash of the search, the prompt version and the model (services/searchCache.ts)
    key: {
      allowNull: false,
      primaryKey: true,
      type: Sequelize.STRING(64),
    },

    results: {
      allowNull: false,
      type: Sequelize.JSONB,
    },

    createdAt: {
      allowNull: false,
      type: Sequelize.DATE,
    },

    updatedAt: {
      allowNull: false,
      type: Sequelize.DATE,
    },
  }),

  down: queryInterface => queryInterface.dropTable('SearchResults'),
};