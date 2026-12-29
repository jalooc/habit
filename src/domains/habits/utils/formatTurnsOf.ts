const formatTurnsOf = (rotationNames: string[]) => {
  const owners = rotationNames.map(name => /s$/i.test(name) ? `${name}’` : `${name}’s`)
  const listed = [owners.slice(0, -1).join(', '), ...owners.slice(-1)].filter(part => part !== '').join(' and ')

  return `${listed} ${owners.length === 1 ? 'turn' : 'turns'}`
}

export default formatTurnsOf
