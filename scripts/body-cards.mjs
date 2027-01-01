// Shared by the render pass and the review. Every still is a specific
// instant from an existing trial. Summary figures come from the measured
// rows and may concern a different part of the same run.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { version } from '../src/physical/world.ts'
import { graspStudies } from '../src/content/grasp.ts'
import { hz } from '../src/physical/schema.ts'
import { feedbackCases, labStudies } from '../src/content/balance.ts'

const groups = {
  hand: {
    section: 'hands',
    title: 'Three kinds of grip',
    ticks: [276, 315, 268],
    note: 'The thumb can oppose one finger or several. Two sticks are two separate rigid bodies. Height is the best rise held for half a second. Peak force is the maximum simultaneous normal force between one digit pad and one load surface.',
    columns: ['Held rise · mm', 'Brush turn', 'Pad on load · peak'],
    values: (r) => [rise(r), degrees(r.brushTurnDeg), r.peakOnLoadN + ' N'],
  },
  grasp: {
    section: 'hands',
    title: 'Grouped pads or five digits?',
    ticks: graspStudies.map(() => 276),
    note: 'Only the hand changes within each pair. The extended approach can hit the desk. Compare the first 90 ticks, lowest rise during ticks 247–276 and absolute motor work on the right digits through tick 315, sampled at 60 Hz.',
    columns: ['Approach peak', 'Rise · mm', 'Opposed over 10 cm · ticks', 'Digit work'],
    values: (r) => [
      r.earlyPeakN + ' N',
      r.minRiseMm.join(' / '),
      r.opposedAndRaisedTicks.join(' / '),
      r.workJ + ' J',
    ],
  },
  sharing: {
    section: 'hands',
    title: 'Sharing the weight',
    ticks: [262, 262, 262, 335],
    note: 'Each person must support over a fifth of the total weight through opposed digits with the payload on the tray. The interval spans ticks 230 to 309. An 8 mm wrist rise shifts the load. An early opening ends the shared hold.',
    columns: ['Mean up · giver / receiver', 'Shared ticks', 'Receiver alone', 'Desk tick'],
    values: (r) => [
      r.meanUpN.join(' / ') + ' N',
      r.longestSharedTicks,
      r.receiverOnlyTicks,
      r.deskTick,
    ],
  },
  handoff: {
    section: 'hands',
    title: 'Gripping versus carrying',
    ticks: [201, 222],
    note: 'Four hands can have opposing fingers on the rails while one person presses down. Compare net upward reactions at tick 201 and the receiver’s force at tick 269. Both feet stay planted.',
    columns: ['Four hands · ticks', 'Both net up · ticks', 'Up at 201 · N', 'Receiver at 269'],
    values: (r) => [
      r.fourHandsTicks,
      r.bothNetUpTicks,
      r.netUpAt201N.join(' / '),
      r.receiverUpAt269N + ' N',
    ],
  },
  slip: {
    section: 'hands',
    title: 'A slip out of sight',
    ticks: [297, 297, 297, 297],
    note: 'A pull starts at tick 245 below the line of sight. The optional reflex tightens a light grip using delayed skin readings. The columns give the first sampled slip, delivery and motor response, followed by height above the start at tick 300.',
    columns: ['Slip tick', 'Felt tick', 'Response tick', 'Rise at 300'],
    values: (r) => [r.slipTick, r.deliveredTick, r.responseTick, r.riseAt300Mm + ' mm'],
  },
  size: {
    section: 'hands',
    title: 'Reaching past an edge',
    ticks: [258, 258],
    note: 'The same desk faces two statures. Lifting the arm before extending it clears the edge for the shorter person. The second attempt uses the same body and surface.',
    columns: ['Held rise · mm', 'Pad on load · peak'],
    values: (r) => [rise(r), r.peakOnLoadN + ' N'],
  },
  shelf: {
    section: 'hands',
    title: 'Above shoulder height',
    ticks: [273, 318, 318, 318],
    note: 'Rotating the upper arm changes the path of the elbow. The first two trials use identical wrist targets. The next two change the hand and stature, then move the object 20 cm farther away.',
    columns: ['Sideways error', 'Contact tick', 'Forward travel'],
    values: (r) => [r.wristDriftMm + ' mm', r.hitTick, r.loads[0].endDeltaMm[2] + ' mm'],
  },
  eyes: {
    section: 'hands',
    title: 'Gaze independent of the head',
    ticks: [137],
    note: 'The private lens follows the measured eye joint. Compare ticks 65 and 137 while the head remains nearly still. The hands, lids and furniture continue to occlude the view.',
    columns: ['Eye turn', 'Head turn', 'Final pitch'],
    values: (r) => [degrees(r.yawTurnDeg), degrees(r.headTurnDeg), degrees(r.endPitchDeg)],
  },
  passage: {
    section: 'movement',
    title: 'Carrying through the palace',
    ticks: [615, 615, 480, 635, 430],
    note: 'Walk, pause for 75 ticks, then resume with the loose load. Clearance measures the trailing edge of the load relative to the doorway plane. A negative value is short of the opening. Check the final height too.',
    columns: ['Clearance', 'Load height', 'Pause drift', 'Screen hit'],
    values: (r) => [
      r.final.behindGateMm + ' mm',
      r.final.loadHeightMm + ' mm',
      r.pauseDriftMm + ' mm',
      r.firstScreenImpact?.tick,
    ],
  },
  feedback: {
    section: 'movement',
    title: 'Balance with delayed signals',
    ticks: [],
    note: 'Compare instant joint feedback with a quantized outer loop consuming body estimates and sole or seat pressure. The fine motor servos still read the simulator every substep. Fall marks a pelvis below 40 cm times stature. Tipped marks a pelvis that rotated at least 90° without crossing that height, for example over a bench.',
    columns: ['Balance', 'Forward', 'Lowest pelvis', 'Peak tilt', 'Recoveries'],
    values: (r) => [
      r.fell ? 'Fall' : r.maxTiltDeg >= 90 ? 'Tipped' : 'Upright',
      r.forwardMm + ' mm',
      r.lowestPelvisMm + ' mm',
      degrees(r.maxTiltDeg),
      r.recoveries.length,
    ],
  },
  cord: {
    section: 'materials',
    title: 'A cord over a moving peg',
    ticks: [154, 154, 154, 190],
    note: 'Compare a rigid assembly with 17 linked capsules. Gravity and contact move both the cord and the peg. The midpoint height is relative to the mean height of both ends, which can be on the floor.',
    columns: ['Midpoint', 'Ends · mm', 'Peg travel'],
    values: (r) => [r.sagMm + ' mm', r.endHeightsMm.join(' / '), r.pegTravelMm + ' mm'],
  },
  seam: {
    section: 'materials',
    title: 'A seam under load',
    ticks: [245, 353, 314, 222],
    note: 'A weld connects two pieces of a load. A large enough translational reaction breaks this predefined seam. Compare a lift, a landing and a square base. Hands use contact in every trial.',
    columns: ['Threshold', 'Peak reaction', 'Break tick'],
    values: (r) => [r.limitN + ' N', r.peakSeamN + ' N', r.broken?.tick ?? 'Intact'],
  },
  heat: {
    section: 'materials',
    title: 'Heat through the hand',
    ticks: [258, 258, 258, 258],
    note: 'The hand and load exchange heat. A programmed preference to release at 40 °C supplied the recorded command. Replay keeps its timing even if the setup changes. The model has no injury or air cooling.',
    columns: ['Peak skin', 'Final load', 'Cue tick', 'Release tick'],
    values: (r) => [r.peakSkinC + ' °C', r.endObjectC + ' °C', r.advisedTick, r.releaseTick],
  },
  pour: {
    section: 'materials',
    title: 'Pouring into a loose bowl',
    ticks: [97, 110, 97, 97, 97, 97],
    note: 'The hand tips a cup holding 373 g. Count sample centres inside each moving vessel after settling. Compare 27 and 64 samples at each rate. The drawn surface approximates the liquid.',
    columns: ['Cup angle', 'Caught', 'Mass caught', 'In cup'],
    values: (r) => [
      degrees(r.tipDeg),
      r.receiver.count + ' / ' + r.parcels,
      r.receiver.grams + ' g',
      r.source.count,
    ],
  },
}
const degrees = (v) => (v === undefined ? undefined : v + '°')
const rise = (r) => r.loads.map((x) => x.sustainedRiseMm).join(' / ')
const read = async (name) => {
  const report = JSON.parse(await readFile('test-results/body/' + name + '.json', 'utf8'))
  assert.equal(report.version, version, 'Rebuild ' + name + ' for this solver')
  assert.equal(report.tickHz, hz, 'Mismatched clock in ' + name)
  return report
}
const scenarios = {
  reachTurn: 'Reach and turn',
  forward230N: 'Forward 230 N',
  lateral220N: 'Side 220 N',
  forward300N: 'Forward 300 N',
  sitRise: 'Sit and rise',
  carry: 'Carry and return',
  backpedal: 'Walk backward',
}

export async function cards() {
  const data = (await read('physical')).results
  const extras = {
    grasp: (await read('hands')).results,
    sharing: (await read('sharing')).results,
    feedback: (await read('feedback')).rows,
    passage: (await read('passage')).results,
  }
  return Object.entries(groups).map(([id, group]) => {
    const source = extras[id] ?? data.filter((r) => r.group === id)
    const [base, fine] = [720, 1440].map((hz) => source.filter((r) => r.baseHz === hz))
    assert.equal(base.length, fine.length, 'Finish both rates for ' + id)
    assert.equal(base.length, id === 'feedback' ? 18 : group.ticks.length, 'Incomplete ' + id)
    const items = base.map((r, index) => {
      const pair = [r, fine[index]]
      assert(
        pair.every((v) => v.name === r.name && v.delayTicks === r.delayTicks && v.mode === r.mode),
      )
      let title = r.name.split(' · ').slice(1).join(' · ')
      let setup = { study: r.name }
      let tick = group.ticks[index]
      if (id === 'slip' && r.delayTicks > 1) {
        setup.study = r.name.split(' · ').slice(0, 2).join(' · ')
        setup.delay = r.delayTicks
      }
      if (id === 'feedback') {
        title =
          scenarios[r.name] +
          ' · ' +
          (r.mode === 'joints'
            ? 'instant'
            : r.delayTicks + (r.delayTicks === 1 ? ' tick' : ' ticks'))
        setup = { study: feedbackCases[r.name]().fixture.name, balance: r.mode }
        if (r.mode === 'delayed') setup.delay = r.delayTicks
        tick = Math.min(
          r.ticks,
          r.name === 'reachTurn'
            ? 201
            : r.name === 'carry'
              ? 339
              : r.name === 'sitRise'
                ? 320
                : 190,
        )
      }
      const study = labStudies.find((s) => s.fixture.name === setup.study)
      assert(study, setup.study)
      assert(tick && tick <= study.duration, 'Unexpected tick for ' + setup.study)
      const values = pair.map((v) => group.values(v).map((n) => n ?? '—'))
      for (const fields of values) {
        assert.equal(fields.length, group.columns.length)
        assert(
          !fields.some((value) => /undefined|NaN|Infinity/.test(String(value))),
          'Incomplete ' + r.name,
        )
      }
      const shot = id + '-' + index + '.jpg'
      return {
        title: title[0].toUpperCase() + title.slice(1),
        setup,
        tick,
        values,
        shot,
        description: study.note,
      }
    })
    return {
      id,
      section: group.section,
      title: group.title,
      note: group.note,
      columns: group.columns,
      items,
    }
  })
}
