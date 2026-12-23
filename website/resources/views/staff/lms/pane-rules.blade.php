{{-- The grades and the pass mark: one rule for every subject and sheet. --}}
@php use App\Support\Results; $on = $rules->on; @endphp
<header><div><h2>{{ __('Grades and pass mark') }}</h2><small>{{ __('The same for every subject and sheet.') }}</small></div></header>
<form method="post" action="{{ route('staff.lms.rules') }}" data-send="stay">@csrf @method('PUT')
    <div class="in">
        <label class="onoff"><span class="switch"><input type="checkbox" name="on" value="1" @checked(old('_token') ? old('on') : $on)></span><span><b>{{ __('Use grades and the pass mark') }}</b><small>{{ __('On the sheets, and beside the marks that trainees see.') }}</small></span></label>
        <label class="fld"><span>{{ __('Pass mark in each subject') }}</span><input name="pass" inputmode="numeric" maxlength="3" required value="{{ old('pass', $rules->pass) }}"></label>
        <h3>{{ __('Lowest mark of each grade') }}</h3>
        <div class="gradeset">@foreach (array_keys(Results::GRADES) as $grade)<label><b>{{ $grade }}</b><input name="marks[{{ $grade }}]" inputmode="numeric" maxlength="3" autocomplete="off" value="{{ old("marks.$grade", $rules->marks[$grade] ?? '') }}"></label>@endforeach</div>
        <p class="muted">{{ __('Leave a grade empty if you do not use it. Below the pass mark it is F.') }}</p>
        <label class="onoff"><span class="switch"><input type="checkbox" name="optional" value="1" @checked(old('_token') ? old('optional') : $rules->optional)></span><span><b>{{ __('Some subjects are optional') }}</b><small>{{ __('The average and result then come from the subjects that have marks. While this is off, a trainee with a subject missing gets neither.') }}</small></span></label>
    </div>
    <footer><button class="btn">{{ __('Save') }}</button><button type="button" class="btn line" data-shut>{{ __('Not now') }}</button></footer>
</form>
