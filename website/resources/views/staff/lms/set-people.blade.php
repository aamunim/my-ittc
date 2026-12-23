@php use App\Support\Learn; @endphp
<form class="lms" method="post" action="{{ route('staff.lms.settings') }}" data-auto>@csrf @method('PUT')
    <h2>{{ __('Trainees and teachers') }}</h2>
    <input type="hidden" name="anonymous" value="0"><label class="onoff"><span class="switch"><input type="checkbox" name="anonymous" value="1" @checked(Learn::anonymous())></span><span><b>{{ __('Trainees can hide their names from classmates when they ask') }}</b><small>{{ __('Teachers always see the name.') }}</small></span></label>
    <input type="hidden" name="teachers_add" value="0"><label class="onoff"><span class="switch"><input type="checkbox" name="teachers_add" value="1" @checked(Learn::teachersAdd())></span><span><b>{{ __('Teachers can add lessons and materials') }}</b><small>{{ __('Only to their own subjects.') }}</small></span></label>
    <h2>{{ __('Handing in assignments') }}</h2>
    <label class="fld"><span>{{ __('Work handed in after the last day') }}</span><select name="late">@foreach (Learn::LATE as $key => $label)<option value="{{ $key }}" @selected(Learn::late() === $key)>{{ __($label) }}</option>@endforeach</select></label>
    <label class="fld"><span>{{ __('Most MB in one hand-in (up to 24)') }}</span><input type="number" name="cap" min="1" max="{{ Learn::MOST }}" value="{{ Learn::cap() }}" required></label>
</form>
