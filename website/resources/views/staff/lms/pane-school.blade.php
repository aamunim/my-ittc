{{-- A school of Practice Teaching: its observer and its trainees. --}}
<header><div><h2>{{ $school->exists ? $school->t('name') : __('New school') }}</h2>@if ($school->address)<small>{{ $school->address }}</small>@endif</div></header>
@if ($school->exists)<form id="drop" method="post" action="{{ route('staff.lms.school.delete', $school) }}" data-ask="{{ __('Delete the school? The trainees\' diaries stay.') }}">@csrf @method('DELETE')</form>@endif
<form method="post" action="{{ route('staff.lms.school', array_filter([$school->id])) }}" data-send="stay">@csrf
    <div class="in">
        <label class="fld"><span>{{ __('Name of the school') }}</span><input name="name" value="{{ old('name', $school->name) }}" maxlength="200" required></label>
        <label class="fld"><span>{{ __('In English') }}</span><input name="name_en" value="{{ old('name_en', $school->name_en) }}" maxlength="200"></label>
        <label class="fld"><span>{{ __('Address') }}</span><input name="address" value="{{ old('address', $school->address) }}" maxlength="300"></label>
        <label class="fld"><span>{{ __('Observing teacher') }}</span><select name="teacher_id"><option value="">{{ __('Not decided yet') }}</option>@foreach ($teachers as $t)<option value="{{ $t->id }}" @selected((int) old('teacher_id', $school->teacher_id) === $t->id)>{{ $t->t('name') }}</option>@endforeach</select></label>
        <h3>{{ __('Trainees') }}</h3><p class="muted">{{ __('Tick those who will teach at this school. Someone at another school moves here when ticked.') }}</p>
        @include('staff.lms.trainee-ticks')
    </div>
    <footer><button class="btn">{{ __('Save') }}</button>@if ($school->exists)<button class="btn line danger" form="drop">{{ __('Delete the school') }}</button>@endif</footer>
</form>
