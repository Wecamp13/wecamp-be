// OP-1: Local
import 'dotenv/config';
import { DataSource, DataSourceOptions } from 'typeorm';
import { SeederOptions } from 'typeorm-extension';

const options: DataSourceOptions & SeederOptions = {
  type: 'postgres',
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  username: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_DATABASE,

  entities: ['dist/**/*.entity.js'],
  migrations: ['dist/database/migrations/*.js'],

  seeds: ['dist/database/seeds/**/*.seeder.js'],
  factories: ['dist/database/factories/**/*.factory.js'],
};

export default new DataSource(options);

// OP-2: Supabase
// import 'dotenv/config';
// import { DataSource, DataSourceOptions } from 'typeorm';
// import { SeederOptions } from 'typeorm-extension';

// const databaseUrl = process.env.DATABASE_URL;

// if (!databaseUrl) {
//   throw new Error('DATABASE_URL is not defined');
// }

// const options: DataSourceOptions & SeederOptions = {
//   type: 'postgres',
//   url: databaseUrl,

//   ssl: {
//     rejectUnauthorized: false,
//   },

//   entities: ['src/**/*.entity.ts'],

//   seeds: ['src/database/seeds/**/*.seeder.ts'],
//   factories: ['src/database/factories/**/*.factory.ts'],
// };

// export default new DataSource(options);
