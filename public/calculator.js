/*
 * KC211 Income Calculator - pure calculation logic.
 * Ported 1:1 from the Flask version:
 *   new_household.py, income_measures.py, program_eligibility.py
 * Works in the browser (window.KC211Calculator) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KC211Calculator = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DATA = { fpl: null, smi: null, ami: null };
  var YEARS = { fpl: null, smi: null, ami: null };

  function loadData(data) {
    DATA.fpl = data.fpl;
    DATA.smi = data.smi;
    DATA.ami = data.ami;
    YEARS.fpl = data.fpl.metadata.year;
    YEARS.smi = data.smi.metadata.year;
    YEARS.ami = data.ami.metadata.year;
  }

  function getYears() { return YEARS; }

  function toNumber(value) {
    if (value === null || value === undefined) return NaN;
    var cleaned = String(value).replace(/,/g, '').trim();
    if (cleaned === '') return NaN;
    var n = Number(cleaned);
    return Number.isFinite(n) ? n : NaN;
  }

  function parseMoney(value) {
    var n = toNumber(value);
    if (Number.isNaN(n)) return null;
    return n;
  }

  function excelCeil(num) {
    return 50 * Math.ceil(Number(num) / 50);
  }

  function pyRound(x) {
    // Python round(): round half to even.
    var f = Math.floor(x);
    var diff = x - f;
    if (diff < 0.5) return f;
    if (diff > 0.5) return f + 1;
    return f % 2 === 0 ? f : f + 1;
  }

  function calculateFpl(annualIncome, householdSize) {
    var pg = DATA.fpl.poverty_guidelines.POVERTY_GUIDELINES_FOR_48_STATES_AND_DC;
    var ratePerPerson = pg.each_addtl_member;
    var base = pg['1_person_family'] - ratePerPerson;
    var fpl = Math.ceil(annualIncome / ((householdSize * ratePerPerson) + base) * 100);
    return fpl / 100;
  }

  function calculateSmi(annualIncome, householdSize) {
    var smiData = DATA.smi.state_median_income;
    var monthly = {
      1: smiData['1_person_family'],
      2: smiData['2_person_family'],
      3: smiData['3_person_family'],
      4: smiData['4_person_family'],
      5: smiData['5_person_family'],
      6: smiData['6_person_family']
    };
    var additionalMemberRate = smiData.additional_member_income;
    var smiLimit;
    if (Object.prototype.hasOwnProperty.call(monthly, householdSize)) {
      smiLimit = monthly[householdSize] * 12;
    } else {
      smiLimit = (monthly[6] + ((householdSize - 6) * additionalMemberRate)) * 12;
    }
    var smi = (annualIncome / smiLimit) * 100;
    return Math.ceil(smi) / 100;
  }

  function calculateAmi(annualIncome, householdSize) {
    var amiData = DATA.ami;
    var low = amiData.area_median_income.low_income_limits;
    var ex = amiData.area_median_income.extremely_low_income_limits;
    var metadata = amiData.metadata;

    var base4 = metadata.median_family_income;
    var base80 = low['4'];
    var base0 = ex['4'] * 2;
    var increment = low['2'] - low['1'];
    var base0_80 = low['1'] - increment;
    var between = base80 * 1.25;

    var initialAmi;
    var ami80Cap;

    if (householdSize < 5) {
      initialAmi = annualIncome / (base0 + (householdSize * (base4 * 0.10))) * 100;
      ami80Cap = base0_80 + base80 * (householdSize * 0.10);
    } else {
      initialAmi = annualIncome / ((base4 * 0.08) * (householdSize - 4) + base4) * 100;
      ami80Cap = base80 + (base80 * (householdSize - 4) * 0.08);
    }

    ami80Cap = excelCeil(ami80Cap);

    var massaged;
    if (householdSize < 5) {
      massaged = base0 + (base4 * 0.10 * householdSize);
    } else {
      massaged = base4 + (base4 * 0.08 * (householdSize - 4));
    }

    var adjusted;
    if (initialAmi >= 71 && initialAmi <= 81) {
      if (householdSize < 5) {
        adjusted = annualIncome / (between + ((householdSize - 4) * between * 0.10)) * 100;
      } else {
        adjusted = annualIncome / (between + ((householdSize - 4) * between * 0.08)) * 100;
      }
    } else {
      adjusted = initialAmi;
    }

    var cap30 = excelCeil(massaged * 0.3);
    var check30 = annualIncome > cap30 && adjusted < 31;

    var cap50 = excelCeil(massaged * 0.5);
    var check50 = annualIncome > cap50 && adjusted < 51;

    var check80 = annualIncome > ami80Cap && adjusted < 81;

    var ami = pyRound(adjusted);
    if (check30) ami = 31;
    else if (check50) ami = 51;
    else if (check80) ami = 81;

    return ami / 100;
  }

  function calculatePercentages(client) {
    client.fpl = calculateFpl(client.annualIncome, client.householdSize);
    client.smi = calculateSmi(client.annualIncome, client.householdSize);
    client.ami = calculateAmi(client.annualIncome, client.householdSize);
    return client;
  }

  function hspEligibility(client) {
    if (client.ami > 0.5) return false;
    if ((client.annualIncome / 12) / client.monthlyRent < 1.5) return false;
    return true;
  }

  function appleHealthEligibility(client) {
    return client.fpl <= 1.38;
  }

  function basicFoodEligibility(client) {
    return client.fpl <= 2;
  }

  function liheapEligibility(client) {
    return client.fpl <= 1.5;
  }

  function pseHelpEligibility(client) {
    return client.ami <= 0.8;
  }

  function eliaEligibility(client) {
    return client.smi <= 0.7;
  }

  function checkEligibility(client) {
    var referrals = [];

    if (client.monthlyRent && client.monthlyRent > 0) {
      if (hspEligibility(client)) referrals.push('Housing Stability Project');
    }
    if (appleHealthEligibility(client)) referrals.push('Apple Health');
    if (basicFoodEligibility(client)) referrals.push('Washington Basic Food Program');
    if (liheapEligibility(client)) referrals.push('Low Income Home Energy Assistance Program (LIHEAP)');
    if (pseHelpEligibility(client)) referrals.push('PSE HELP - PSE Customers Only');
    if (eliaEligibility(client)) referrals.push('Emergency Low Income Assistance (ELIA) - SCL Customers Only');

    return referrals;
  }

  function calculateAge(dobString) {
    // dobString is YYYY-MM-DD (from input type=date)
    if (!dobString || !/^\d{4}-\d{2}-\d{2}$/.test(dobString)) return null;
    var parts = dobString.split('-');
    var year = parseInt(parts[0], 10);
    var month = parseInt(parts[1], 10);
    var day = parseInt(parts[2], 10);
    var dob = new Date(Date.UTC(year, month - 1, day));
    if (dob.getUTCFullYear() !== year || dob.getUTCMonth() !== month - 1 || dob.getUTCDate() !== day) return null;
    var now = new Date();
    var age = now.getUTCFullYear() - year;
    var m = now.getUTCMonth() + 1 - month;
    if (m < 0 || (m === 0 && now.getUTCDate() < day)) age -= 1;
    if (age < 0) return null;
    return age;
  }

  function buildHousehold(input) {
    var annualIncome = toNumber(input.incomeAmount);
    if (Number.isNaN(annualIncome)) {
      throw new Error('Enter a gross income amount.');
    }
    if (input.incomeType === 'Monthly') annualIncome = annualIncome * 12;

    var householdSize = parseInt(input.householdSize, 10);
    if (!Number.isInteger(householdSize) || householdSize < 1 || householdSize > 99) {
      throw new Error('Household size must be at least 1 and less than 100.');
    }

    var client = {
      annualIncome: annualIncome,
      householdSize: householdSize,
      hasChildren: !!input.hasChildren,
      monthlyRent: null,
      age: null
    };

    if (input.monthlyRent !== null && input.monthlyRent !== undefined && String(input.monthlyRent).trim() !== '') {
      var rent = parseMoney(input.monthlyRent);
      if (rent === null || rent < 0) throw new Error('Enter a valid monthly rent amount, or leave it blank.');
      client.monthlyRent = rent;
    }

    if (input.dob) client.age = calculateAge(input.dob);

    calculatePercentages(client);
    client.programs = checkEligibility(client);
    return client;
  }

  return {
    loadData: loadData,
    getYears: getYears,
    parseMoney: parseMoney,
    toNumber: toNumber,
    calculateFpl: calculateFpl,
    calculateSmi: calculateSmi,
    calculateAmi: calculateAmi,
    calculatePercentages: calculatePercentages,
    checkEligibility: checkEligibility,
    calculateAge: calculateAge,
    buildHousehold: buildHousehold
  };
}));
