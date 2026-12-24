/* KC211 Income Calculator - browser wiring for the static version. */
(function () {
  'use strict';

  var CURRENT_YEAR = 2026;
  var Calc = window.KC211Calculator;

  var form = document.getElementById('calc-form');
  var errorBox = document.getElementById('error');
  var results = document.getElementById('results');
  var dobInput = document.getElementById('dob');
  var ageResult = document.getElementById('age-result');
  var incomeInput = document.getElementById('income_amount');
  var rentInput = document.getElementById('monthly_rent');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.add('show');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.remove('show');
  }

  function formatMoneyInput(input) {
    var raw = input.value.replace(/[^0-9.]/g, '');
    if (raw === '') {
      input.value = '';
      return;
    }
    var parsed = parseFloat(raw);
    if (isNaN(parsed)) {
      input.value = '';
      return;
    }
    var maxValue = 999999999;
    parsed = Math.min(parsed, maxValue);
    var parts = parsed.toString().split('.');
    var whole = parts[0].replace(/^0+(?=\d)/, '');
    if (whole === '') whole = '0';
    whole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    input.value = parts.length > 1 ? whole + '.' + parts[1] : whole;
  }

  incomeInput.addEventListener('input', function () { formatMoneyInput(incomeInput); });
  rentInput.addEventListener('input', function () { formatMoneyInput(rentInput); });

  function updateAge() {
    if (!dobInput.value) {
      ageResult.textContent = '';
      return;
    }
    var age = Calc.calculateAge(dobInput.value);
    ageResult.textContent = age === null ? 'Invalid DOB' : String(age);
  }
  dobInput.addEventListener('change', updateAge);
  dobInput.addEventListener('input', updateAge);

  function loadYearData(year) {
    var base = 'data/median_income/';
    return Promise.all([
      fetch(base + 'FPL/poverty_guidelines_' + year + '.json').then(function (r) {
        if (!r.ok) throw new Error('Could not load FPL data.');
        return r.json();
      }),
      fetch(base + 'SMI/wa_smi_chart_' + year + '.json').then(function (r) {
        if (!r.ok) throw new Error('Could not load SMI data.');
        return r.json();
      }),
      fetch(base + 'AMI/seattle_bellevue_hud_ami_' + year + '.json').then(function (r) {
        if (!r.ok) throw new Error('Could not load AMI data.');
        return r.json();
      })
    ]).then(function (data) {
      Calc.loadData({ fpl: data[0], smi: data[1], ami: data[2] });
      var years = Calc.getYears();
      document.getElementById('year-fpl').textContent = years.fpl;
      document.getElementById('year-smi').textContent = years.smi;
      document.getElementById('year-ami').textContent = years.ami;
      document.getElementById('footer-years').textContent =
        'Income guideline data: FPL ' + years.fpl + ' · SMI ' + years.smi + ' · AMI ' + years.ami;
    });
  }

  function showResults(client) {
    function pct(v) { return Math.round(v * 100) + '%'; }
    document.getElementById('res-fpl').textContent = pct(client.fpl);
    document.getElementById('res-smi').textContent = pct(client.smi);
    document.getElementById('res-ami').textContent = pct(client.ami);

    var programsBox = document.getElementById('programs');
    programsBox.innerHTML = '';
    if (client.programs.length === 0) {
      var none = document.createElement('p');
      none.className = 'none';
      none.textContent = 'No programs matched on income alone.';
      programsBox.appendChild(none);
    } else {
      client.programs.forEach(function (program) {
        var div = document.createElement('div');
        div.className = 'program';
        div.textContent = program;
        programsBox.appendChild(div);
      });
    }
    results.classList.add('show');
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    clearError();

    var input = {
      dob: dobInput.value || null,
      householdSize: document.getElementById('household_size').value,
      incomeType: document.getElementById('income_type').value,
      incomeAmount: incomeInput.value,
      hasChildren: document.getElementById('has_children').checked,
      monthlyRent: rentInput.value
    };

    if (!input.incomeAmount || input.incomeAmount.trim() === '') {
      results.classList.remove('show');
      showError('Enter a gross income amount.');
      return;
    }
    if (!input.householdSize || input.householdSize.trim() === '') {
      results.classList.remove('show');
      showError('Household size is required.');
      return;
    }

    try {
      var client = Calc.buildHousehold(input);
      showResults(client);
    } catch (err) {
      results.classList.remove('show');
      showError(err && err.message ? err.message : 'Something went wrong with the calculation.');
    }
  });

  document.getElementById('reset-btn').addEventListener('click', function () {
    form.reset();
    clearError();
    results.classList.remove('show');
    ageResult.textContent = '';
  });

  loadYearData(CURRENT_YEAR).catch(function (err) {
    showError('Could not load the income guideline data (' + err.message + '). If you opened this file directly, serve the folder over HTTP instead.');
  });
}());
