import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { csvRowsToEmployeePayloads, employeeCsvTemplate, parseEmployeeCsv } from './csv-import'

const refs = {
  branchId: [{ id: 'BR-1', name: 'Siège Poto-Poto' }],
  departmentId: [{ id: 'DEP-1', name: 'Ressources humaines' }],
}

describe('import des employés', () => {
  it('accepte le modèle téléchargé, tel quel', () => {
    const [p] = csvRowsToEmployeePayloads(parseEmployeeCsv(employeeCsvTemplate('Siège Poto-Poto')), refs)
    assert.equal(p.branchId, 'BR-1')
    assert.equal(p.gender, 'Male')
    assert.equal(p.hireDate, '2024-03-01')
    assert.equal(p.isActive, true)
  })

  it('retrouve branche et département par leur nom, sans tenir compte des accents', () => {
    const csv = 'prenom,nom,branche,departement\nGrâce,Ngoma,siege poto-poto,RESSOURCES HUMAINES\n'
    const [p] = csvRowsToEmployeePayloads(parseEmployeeCsv(csv), refs)
    assert.deepEqual([p.branchId, p.departmentId], ['BR-1', 'DEP-1'])
  })

  it('accepte encore l’ancien modèle technique', () => {
    const [p] = csvRowsToEmployeePayloads(parseEmployeeCsv('firstName,lastName,branchId\nA,B,BR-1\n'), refs)
    assert.equal(p.branchId, 'BR-1')
  })

  it('dit la ligne et ce qui ne va pas', () => {
    assert.throws(() => csvRowsToEmployeePayloads(parseEmployeeCsv('Prénom;Nom;Branche\nA;B;Lune\n'), refs), /Ligne 2.*Lune/)
    assert.throws(
      () => csvRowsToEmployeePayloads(parseEmployeeCsv('Prénom;Nom;Branche;Date de naissance\nA;B;BR-1;31/02/1990\n'), refs),
      /Ligne 2.*31\/02\/1990/,
    )
  })
})
