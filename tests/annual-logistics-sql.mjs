// PostgreSQL local: soma anual e contagem distinta no ano, sem banco real.
import fs from 'node:fs/promises';import path from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';import assert from 'node:assert/strict';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const {PGlite}=await import(pathToFileURL(path.join(root,'_tmp/producao-formula-testenv/node_modules/@electric-sql/pglite/dist/index.js')));const db=new PGlite();
async function query(name){const s=await fs.readFile(path.join(root,'bi-visao-geral/backend/bi_generic',name),'utf8');let i=0;return s.match(/QUERY\s*=\s*"""([\s\S]*?)"""/)[1].replaceAll('%%','%').replace(/%s/g,()=>'$'+ ++i);}
try{
 await db.exec(`CREATE SCHEMA logistica_html;CREATE TABLE logistica_html.fatos_atual(data date,fonte text,valor numeric,descricao text,unidade text,oc text,frete numeric,frete_total numeric);
 INSERT INTO logistica_html.fatos_atual VALUES
 ('2026-01-02','ocorrencias',10,'DIARIA',null,null,null,null),('2026-03-02','ocorrencias',20,'DIÁRIA',null,null,null,null),('2026-03-02','ocorrencias',999,'OUTRA',null,null,null,null),
 ('2026-01-02','cargas',null,null,'1','A',null,null),('2026-01-02','cargas',null,null,'1','B',null,null),('2026-03-02','cargas',null,null,'1','A',null,null),('2026-03-02','cargas',null,null,'1','C',null,null),
 ('2026-01-02','diferenca_frete',null,null,'1','A',10,0),('2026-03-02','diferenca_frete',null,null,'1','A',0,20);`);
 const daily=await query('mapa_calor_diarias.py'),deviations=await query('mapa_calor_complemento.py');
 const year=(await db.query(daily,['year','2026-01-01','2026-12-21'])).rows;assert.equal(year.length,1);assert.equal(Number(year[0].valor),30);
 const months=(await db.query(daily,['month','2026-01-01','2026-12-21'])).rows;assert.equal(months.length,2);assert.notEqual(Number(year[0].valor),months.reduce((n,r)=>n+Number(r.valor),0)/2);
 const orders=(await db.query(deviations,['year','2026-01-01','2026-12-21','year','2026-01-01','2026-12-21'])).rows[0];assert.equal(Number(orders.total_ocs),3);assert.equal(Number(orders.ocs_com_complemento),1);
 console.log('PASS: annual daily-expense SUM (30, not monthly mean 15), original description filter and distinct OC across the whole year.');
}finally{await db.close();}
