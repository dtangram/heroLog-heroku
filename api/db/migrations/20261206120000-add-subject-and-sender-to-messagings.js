module.exports = {
  up: async (queryInterface, Sequelize) => {
    const columns = await queryInterface.describeTable('Messagings');

    if (!columns.subject) {
      await queryInterface.addColumn('Messagings', 'subject', { type: Sequelize.STRING });
    }

    if (!columns.userSent) {
      await queryInterface.addColumn('Messagings', 'userSent', {
        type: Sequelize.UUID,
        // A deleted account's sent messages stay in the other person's inbox
        references: { model: 'Users', key: 'id' },
        onDelete: 'SET NULL',
      });
    } else if (columns.userSent.type !== 'UUID') {
      await queryInterface.sequelize.query('ALTER TABLE "Messagings" ALTER COLUMN "userSent" TYPE uuid USING NULL');
      await queryInterface.addConstraint('Messagings', {
        fields: ['userSent'],
        type: 'foreign key',
        name: 'Messagings_userSent_fkey',
        references: { table: 'Users', field: 'id' },
        onDelete: 'SET NULL',
      });
    }
  },

  down: async queryInterface => {
    await queryInterface.removeColumn('Messagings', 'userSent');
    await queryInterface.removeColumn('Messagings', 'subject');
  },
};