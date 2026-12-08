-- Which picture a thumbnail job is making: each choice has files of its own.
alter table job add column generation text;
